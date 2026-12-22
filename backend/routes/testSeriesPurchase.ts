import { Router, Response, Request } from 'express';
import crypto from 'crypto';
import { authenticate, optionalAuth, isStaffRequest, AuthRequest } from '../middleware/auth';
import { requireAdmin } from '../middleware/role';
import { prisma } from '../prisma';
import { EntitlementService } from '../services/entitlementService';
import { TestSeriesOrderService, RequestedCartItem } from '../services/testSeriesOrderService';
import { AuditLogService } from '../services/auditLogService';
import { issueReceiptForTestSeriesOrder } from '../services/receiptService';
import { razorpay } from '../services/razorpay';
import { db, lmsDB } from '../db';

const router = Router();

/**
 * GET /api/test-series/:seriesId/plans
 * Public / Auth endpoint to retrieve active purchasable plans for a test series
 */
router.get('/:seriesId/plans', optionalAuth, async (req: AuthRequest, res: Response) => {
  try {
    const seriesId = req.params.seriesId as string;
    let targetIds = [seriesId];
    let resolvedTs: any = null;
    try {
      resolvedTs = await db.getTestSeriesBySlugOrId(seriesId);
      if (!resolvedTs) {
        resolvedTs = await lmsDB.getTestSeriesById(seriesId);
      }
      if (resolvedTs) {
        if (resolvedTs.id) targetIds.push(resolvedTs.id);
        if (resolvedTs.slug) targetIds.push(resolvedTs.slug);
      }
    } catch (_) {}
    targetIds = Array.from(new Set(targetIds.filter(Boolean)));

    const savedPlans = await prisma.test_series_plans.findMany({
      where: { series_id: { in: targetIds } },
      orderBy: { sequence_start_number: 'asc' }
    });
    let plans = savedPlans.filter(p => p.is_active);
    if (req.query.all === '1') {
      // Switched-off packages too: all of them for staff, for students only those they own
      if (isStaffRequest(req)) {
        plans = savedPlans;
      } else if (req.user) {
        const owned = await EntitlementService.getUserEntitlements(req.user.userId);
        plans = savedPlans.filter(p => p.is_active || owned.some((e: any) =>
          e.status === 'ACTIVE' && targetIds.includes(e.series_id) && e.entitlement_type === p.plan_code));
      }
    }

    // Deduplicate by plan_code, preferring most recently updated record
    const planMap = new Map<string, any>();
    plans.forEach(p => {
      if (!planMap.has(p.plan_code)) {
        planMap.set(p.plan_code, p);
      } else {
        const existing = planMap.get(p.plan_code);
        if (new Date(p.updated_at || p.created_at || 0) >= new Date(existing.updated_at || existing.created_at || 0)) {
          planMap.set(p.plan_code, p);
        }
      }
    });

    // A series that never had a package of its own is sold as one, at the price of the series.
    // Once there is a saved one, also a switched-off one, only the saved ones count.
    if (savedPlans.length === 0 && resolvedTs) {
      const price = Number(resolvedTs.price) || 0;
      const disc = resolvedTs.discountedPrice !== undefined && resolvedTs.discountedPrice !== null ? Number(resolvedTs.discountedPrice) : null;
      planMap.set('FULL', {
        id: `${resolvedTs.id || seriesId}-full`,
        series_id: resolvedTs.id || seriesId,
        plan_code: 'FULL',
        title: resolvedTs.title || 'FULL Package',
        description: resolvedTs.description || 'Full Test Series Pass',
        sequence_start_number: 1,
        sequence_end_number: Number(resolvedTs.totalTests) || 40,
        price,
        discounted_price: price > 0 ? disc : null,
        is_active: true,
        is_auto: true
      });
    }

    res.json({ success: true, data: Array.from(planMap.values()) });
  } catch (err: any) {
    res.status(500).json({ success: false, error: err.message });
  }
});

/**
 * POST /api/test-series/plans/admin
 * Admin endpoint to upsert test series plan configurations (MINI, HALF, FULL)
 * Includes Phase 5 package hierarchy validation & Phase 6B persistent commercial audit logging
 */
router.post('/plans/admin', authenticate, requireAdmin, async (req: AuthRequest, res: Response) => {
  try {
    const { seriesId, planCode, title, description, sequenceStartNumber, sequenceEndNumber, price, discountedPrice, includedQuizIds, isActive } = req.body;

    if (!seriesId || !planCode || sequenceEndNumber === undefined || price === undefined) {
      res.status(400).json({ success: false, error: 'seriesId, planCode, sequenceEndNumber, and price are required.' });
      return;
    }

    const sanitizedPlanCode = String(planCode).trim().toUpperCase().replace(/[^A-Z0-9_]/g, '_');
    if (!sanitizedPlanCode || sanitizedPlanCode.length < 2) {
      res.status(400).json({ success: false, error: 'Invalid planCode. Must be at least 2 alphanumeric characters.' });
      return;
    }

    // Cumulative Packages cover test papers starting from sequenceStartNumber (defaults to 1)
    const numSeqStart = Number(sequenceStartNumber) > 0 ? Number(sequenceStartNumber) : 1;
    const numSeqEnd = Number(sequenceEndNumber);
    const numPrice = Number(price);

    // Format included quiz IDs as JSON string if passed
    const formattedQuizIds = Array.isArray(includedQuizIds)
      ? JSON.stringify(includedQuizIds)
      : (typeof includedQuizIds === 'string' ? includedQuizIds : null);

    // Validation 1: Price and Sequence Range Boundaries
    if (isNaN(numPrice) || numPrice < 0) {
      res.status(400).json({ success: false, error: 'Price must be a valid non-negative number.' });
      return;
    }

    if (isNaN(numSeqStart) || isNaN(numSeqEnd) || numSeqStart > numSeqEnd) {
      res.status(400).json({ success: false, error: 'sequenceStartNumber must be less than or equal to sequenceEndNumber.' });
      return;
    }

    let canonicalSeriesId = seriesId;
    let resolvedTs: any = null;
    try {
      resolvedTs = await db.getTestSeriesBySlugOrId(seriesId);
      if (!resolvedTs) {
        resolvedTs = await lmsDB.getTestSeriesById(seriesId);
      }
      if (resolvedTs && resolvedTs.id) {
        canonicalSeriesId = resolvedTs.id;
      }
    } catch (_) {}

    // Ensure lms_courses record exists for canonicalSeriesId to satisfy FK constraint on test_series_plans
    try {
      const existingCourse = await prisma.lms_courses.findUnique({ where: { id: canonicalSeriesId } });
      if (!existingCourse) {
        // Build a unique slug: prefer resolvedTs.slug, fallback to canonicalSeriesId
        const desiredSlug = (resolvedTs?.slug as string | undefined) || canonicalSeriesId;
        // Check if slug is taken by a DIFFERENT course
        const slugConflict = await prisma.lms_courses.findUnique({ where: { slug: desiredSlug } });
        const finalSlug = slugConflict && slugConflict.id !== canonicalSeriesId
          ? `${desiredSlug}-${canonicalSeriesId.replace(/[^a-z0-9]/gi, '').slice(-8)}`
          : desiredSlug;
        await prisma.lms_courses.create({
          data: {
            id: canonicalSeriesId,
            title: resolvedTs?.title || title || 'Test Series Program',
            slug: finalSlug,
            description: resolvedTs?.description || '',
            category: resolvedTs?.category || 'Test Series',
            fee: Number(resolvedTs?.price || numPrice || 0),
            isPublished: true
          }
        });
      }
    } catch (_) {
      // If lms_courses row still doesn't exist, the test_series_plans upsert will fail with FK error.
      // Check existence one more time to surface a meaningful error.
      const check = await prisma.lms_courses.findUnique({ where: { id: canonicalSeriesId } });
      if (!check) {
        res.status(400).json({ success: false, error: `Test series '${seriesId}' could not be resolved to a known course. Please ensure the test series exists before creating plans.` });
        return;
      }
    }

    // Find existing plan for audit logging
    const existingPlans = await prisma.test_series_plans.findMany({
      where: { series_id: canonicalSeriesId }
    });

    const oldPlan = existingPlans.find(p => p.plan_code === sanitizedPlanCode);

    const plan = await (prisma.test_series_plans as any).upsert({
      where: {
        series_id_plan_code: {
          series_id: canonicalSeriesId,
          plan_code: sanitizedPlanCode
        }
      },
      update: {
        title: title || (sanitizedPlanCode === 'COMPLETE' ? 'COMPLETE TEST SERIES' : `${sanitizedPlanCode} Package`),
        description: description || null,
        sequence_start_number: numSeqStart,
        sequence_end_number: numSeqEnd,
        price: numPrice,
        discounted_price: discountedPrice !== undefined && discountedPrice !== null ? Number(discountedPrice) : null,
        included_quiz_ids: formattedQuizIds,
        is_active: isActive !== undefined ? Boolean(isActive) : true
      },
      create: {
        series_id: canonicalSeriesId,
        plan_code: sanitizedPlanCode,
        title: title || (sanitizedPlanCode === 'COMPLETE' ? 'COMPLETE TEST SERIES' : `${sanitizedPlanCode} Package`),
        description: description || null,
        sequence_start_number: numSeqStart,
        sequence_end_number: numSeqEnd,
        price: numPrice,
        discounted_price: discountedPrice !== undefined && discountedPrice !== null ? Number(discountedPrice) : null,
        included_quiz_ids: formattedQuizIds,
        is_active: isActive !== undefined ? Boolean(isActive) : true
      }
    });

    // Determine audit log action
    let actionType: 'PLAN_PRICE_CHANGE' | 'PLAN_BOUNDARY_CHANGE' | 'PLAN_ACTIVATION_CHANGE' = 'PLAN_PRICE_CHANGE';
    if (oldPlan && oldPlan.sequence_end_number !== numSeqEnd) {
      actionType = 'PLAN_BOUNDARY_CHANGE';
    } else if (oldPlan && oldPlan.is_active !== plan.is_active) {
      actionType = 'PLAN_ACTIVATION_CHANGE';
    }

    // Persist Commercial Audit Log atomically / safely
    await AuditLogService.log({
      adminId: req.user!.userId,
      action: actionType,
      entityType: 'PLAN',
      entityId: plan.id,
      seriesId: seriesId,
      oldValue: oldPlan ? { price: oldPlan.price, boundary: oldPlan.sequence_end_number, active: oldPlan.is_active } : null,
      newValue: { price: plan.price, boundary: plan.sequence_end_number, active: plan.is_active }
    });

    res.json({ success: true, data: plan });
  } catch (err: any) {
    res.status(500).json({ success: false, error: err.message });
  }
});

/**
 * DELETE /api/test-series/plans/admin/:planId
 * Admin endpoint to delete a package of one series. It is only switched off when students own it (their
 * access is read from it) or when it is the last one (else the series would be sold at its own price again).
 */
router.delete('/plans/admin/:planId', authenticate, requireAdmin, async (req: AuthRequest, res: Response) => {
  try {
    const planId = req.params.planId as string;
    if (!planId) {
      res.status(400).json({ success: false, error: 'planId is required.' });
      return;
    }

    const plan = await prisma.test_series_plans.findUnique({ where: { id: planId } });
    if (!plan) {
      res.status(404).json({ success: false, error: 'This package does not exist any more. Reload the page.' });
      return;
    }

    const owners = await prisma.user_entitlements.count({
      where: { series_id: plan.series_id, entitlement_type: plan.plan_code, status: 'ACTIVE' }
    });
    const others = await prisma.test_series_plans.count({ where: { series_id: plan.series_id, id: { not: plan.id } } });
    // Somebody may be paying for it right now
    const open = await prisma.order_items.count({
      where: { plan_id: plan.id, orders: { status: { in: ['CREATED', 'PENDING'] }, created_at: { gt: new Date(Date.now() - 60 * 60 * 1000) } } }
    });
    const hidden = owners > 0 || others === 0 || open > 0;
    if (hidden) {
      await prisma.test_series_plans.update({ where: { id: plan.id }, data: { is_active: false } });
    } else {
      await prisma.test_series_plans.delete({ where: { id: plan.id } });
    }

    await AuditLogService.log({
      adminId: req.user!.userId,
      action: 'PLAN_ACTIVATION_CHANGE',
      entityType: 'PLAN',
      entityId: plan.id,
      seriesId: plan.series_id,
      oldValue: { code: plan.plan_code, price: plan.price, boundary: plan.sequence_end_number, active: plan.is_active },
      newValue: { active: false, deleted: !hidden }
    });

    res.json({ success: true, data: { hidden, owners } });
  } catch (err: any) {
    res.status(500).json({ success: false, error: err.message });
  }
});

/**
 * POST /api/test-series/quizzes/pricing/admin
 * Admin endpoint to configure individual test price & standalone purchasability
 */
router.post('/quizzes/pricing/admin', authenticate, requireAdmin, async (req: AuthRequest, res: Response) => {
  try {
    const { seriesId, quizId, individualPrice, isStandalonePurchasable, isFree } = req.body;

    if (!seriesId || !quizId || individualPrice === undefined) {
      res.status(400).json({ success: false, error: 'seriesId, quizId, and individualPrice are required.' });
      return;
    }

    const numPrice = Number(individualPrice);
    if (isNaN(numPrice) || numPrice < 0) {
      res.status(400).json({ success: false, error: 'individualPrice must be a valid non-negative number.' });
      return;
    }

    let updatedQuiz: any = null;

    try {
      const quiz = await prisma.lms_quizzes.findUnique({
        where: { id: quizId }
      });

      let validSeriesIds = [seriesId];
      try {
        const ts = await lmsDB.getTestSeriesById(seriesId);
        if (ts) {
          if (ts.id) validSeriesIds.push(ts.id);
          if (ts.slug) validSeriesIds.push(ts.slug);
        }
      } catch (_) {}
      validSeriesIds = Array.from(new Set(validSeriesIds.filter(Boolean)));

      if (!quiz || (quiz.courseId && !validSeriesIds.includes(quiz.courseId))) {
        res.status(400).json({ success: false, error: `Quiz '${quizId}' does not belong to series '${seriesId}'.` });
        return;
      }

      const updateData: any = {
        individual_price: numPrice,
        is_standalone_purchasable: isStandalonePurchasable !== undefined ? Boolean(isStandalonePurchasable) : true
      };
      if (isFree !== undefined) {
        updateData.isFree = Boolean(isFree);
      }

      updatedQuiz = await prisma.lms_quizzes.update({
        where: { id: quizId },
        data: updateData
      });

      const actionType = quiz.individual_price !== numPrice ? 'QUIZ_PRICE_CHANGE' : 'STANDALONE_PURCHASABLE_CHANGE';

      // Persist Commercial Audit Log
      try {
        await AuditLogService.log({
          adminId: req.user!.userId,
          action: actionType,
          entityType: 'QUIZ',
          entityId: quizId,
          seriesId: seriesId,
          oldValue: { price: quiz.individual_price, standalone: quiz.is_standalone_purchasable, isFree: quiz.isFree },
          newValue: { price: updatedQuiz.individual_price, standalone: updatedQuiz.is_standalone_purchasable, isFree: updatedQuiz.isFree }
        });
      } catch (_) {}
    } catch (dbErr: any) {
      console.warn('[QuizPricingAdmin] Prisma DB notice, updating via lmsDB store fallback:', dbErr.message);
      try {
        const localQuiz = await lmsDB.getQuizById(quizId);
        if (localQuiz) {
          const patch = {
            ...localQuiz,
            individualPrice: numPrice,
            individual_price: numPrice,
            is_standalone_purchasable: isStandalonePurchasable !== undefined ? Boolean(isStandalonePurchasable) : true,
            ...(isFree !== undefined ? { isFree: Boolean(isFree), is_free: Boolean(isFree) } : {})
          };
          await lmsDB.updateQuiz(quizId, patch);
          updatedQuiz = patch;
        }
      } catch (_) {}
    }

    if (!updatedQuiz) {
      try {
        const patch = {
          individualPrice: numPrice,
          individual_price: numPrice,
          is_standalone_purchasable: isStandalonePurchasable !== undefined ? Boolean(isStandalonePurchasable) : true,
          ...(isFree !== undefined ? { isFree: Boolean(isFree), is_free: Boolean(isFree) } : {})
        };
        await lmsDB.updateQuiz(quizId, patch);
        updatedQuiz = { id: quizId, ...patch };
      } catch (_) {}
    }

    res.json({ success: true, data: updatedQuiz || { quizId, individualPrice: numPrice } });
  } catch (err: any) {
    res.status(500).json({ success: false, error: err.message });
  }
});

/**
 * POST /api/test-series/cart/preview
 * Authoritative Server-Side Cart Preview & Price Recalculation API
 * Uses optionalAuth to allow unauthenticated preview calculations for guest users
 */
router.post('/cart/preview', optionalAuth, async (req: AuthRequest, res: Response) => {
  try {
    const { seriesId, items } = req.body;
    if (!seriesId || !Array.isArray(items) || items.length === 0) {
      res.status(400).json({ success: false, error: 'seriesId and items array are required.' });
      return;
    }

    const userId = req.user?.userId || 'anonymous-guest';
    const preview = await TestSeriesOrderService.generateCartPreview(userId, seriesId, items as RequestedCartItem[]);

    res.json({ success: true, data: preview });
  } catch (err: any) {
    console.error('[CartPreview Error]:', err.message);
    res.status(400).json({ success: false, error: err.message });
  }
});

/**
 * POST /api/test-series/order/create
 * Creates an order in state CREATED / PENDING and returns Razorpay Checkout parameters
 */
router.post('/order/create', authenticate, async (req: AuthRequest, res: Response) => {
  try {
    const { seriesId, items, idempotencyKey } = req.body;
    if (!seriesId || !Array.isArray(items) || items.length === 0) {
      res.status(400).json({ success: false, error: 'seriesId and items array are required.' });
      return;
    }

    const userId = req.user!.userId;
    const token = idempotencyKey || `idemp_${userId}_${seriesId}_${Date.now()}`;

    const order = await TestSeriesOrderService.createOrder(userId, seriesId, items as RequestedCartItem[], token);

    // Prepare Razorpay Order if net_amount > 0
    let razorpayOrder;
    const amountInPaise = order.net_amount * 100;

    if (amountInPaise > 0) {
      try {
        razorpayOrder = await razorpay.orders.create({
          amount: amountInPaise,
          currency: order.currency,
          receipt: order.order_number,
          notes: {
            orderId: order.id,
            userId,
            seriesId
          }
        });
      } catch (e: any) {
        // In production a failed gateway order must stop checkout: a simulated order
        // id would otherwise be accepted later as if it were paid.
        if (process.env.NODE_ENV === 'production') {
          console.error('[OrderCreate] Razorpay order creation failed:', e?.message || e);
          res.status(502).json({ success: false, error: 'Payment gateway is not reachable right now. Please try again in a minute.' });
          return;
        }
        console.warn('Razorpay order creation fallback (dev only):', e.message);
        razorpayOrder = {
          id: `order_sim_${Date.now()}`,
          amount: amountInPaise,
          currency: order.currency
        };
      }
    } else {
      // Free or 100% Upgrade Discounted Order: Fulfill immediately
      const fulfillment = await TestSeriesOrderService.fulfillOrder(order.id, 'FREE_ZERO_AMOUNT', 'FREE', 'SYSTEM');
      res.json({
        success: true,
        message: 'Order fulfilled instantly (Zero payable amount).',
        data: {
          order: fulfillment.order,
          isFreeFulfillment: true
        }
      });
      return;
    }

    // Attach gateway order ID to order record
    await prisma.orders.update({
      where: { id: order.id },
      data: { gateway_order_id: razorpayOrder.id, status: 'PENDING' }
    });

    res.json({
      success: true,
      data: {
        orderId: order.id,
        orderNumber: order.order_number,
        netAmount: order.net_amount,
        currency: order.currency,
        gatewayOrderId: razorpayOrder.id,
        key: process.env.RAZORPAY_KEY_ID || 'rzp_test_TTzBxGpMqc0rAD'
      }
    });
  } catch (err: any) {
    console.error('[OrderCreate Error]:', err.message);
    res.status(400).json({ success: false, error: err.message });
  }
});

/**
 * POST /api/test-series/order/verify
 * Verifies Razorpay payment signature & triggers idempotent fulfillment
 */
router.post('/order/verify', authenticate, async (req: AuthRequest, res: Response) => {
  try {
    const { orderId, razorpayPaymentId, razorpaySignature } = req.body;

    if (!orderId || !razorpayPaymentId) {
      res.status(400).json({ success: false, error: 'orderId and razorpayPaymentId are required.' });
      return;
    }

    // The order must exist and belong to the logged-in student
    const order: any = await prisma.orders.findUnique({ where: { id: String(orderId) } });
    if (!order || String(order.user_id) !== String(req.user!.userId)) {
      res.status(404).json({ success: false, error: 'Order not found.' });
      return;
    }

    // Already paid (for example the webhook got there first): nothing more to check
    if (String(order.status) === 'PAID') {
      res.json({ success: true, message: 'Order already fulfilled.', data: order });
      return;
    }

    // Always use the gateway order id saved when the order was created, never one from the browser
    const gOrderId: string = order.gateway_order_id || '';
    const isSimulated = gOrderId.startsWith('order_sim_') || gOrderId.startsWith('order_ts_');
    const isProduction = process.env.NODE_ENV === 'production';

    if (!gOrderId || (isSimulated && isProduction)) {
      res.status(400).json({ success: false, error: 'This order has no valid payment attached.', code: 'PAY_NO_GATEWAY_ORDER' });
      return;
    }

    if (!isSimulated) {
      const key_secret = process.env.RAZORPAY_KEY_SECRET || '4ViOK1jEPrPtZPYcou4ut48V';

      // 1. Signature is required: it proves this payment id belongs to this gateway order
      if (!razorpaySignature) {
        res.status(400).json({ success: false, error: 'Payment signature is required for verification.', code: 'PAY_SIGNATURE_REQUIRED' });
        return;
      }
      const generatedSignature = crypto
        .createHmac('sha256', key_secret)
        .update(gOrderId + '|' + razorpayPaymentId)
        .digest('hex');
      const sigOk = generatedSignature.length === String(razorpaySignature).length &&
        crypto.timingSafeEqual(Buffer.from(generatedSignature), Buffer.from(String(razorpaySignature)));
      if (!sigOk) {
        res.status(400).json({ success: false, error: 'Payment signature verification failed.', code: 'PAY_001' });
        return;
      }

      // 2. Confirm with Razorpay that the money was actually received for the full amount
      let payment: any;
      try {
        payment = await razorpay.payments.fetch(String(razorpayPaymentId));
      } catch (fetchErr: any) {
        console.error('[OrderVerify] Razorpay payment lookup failed:', fetchErr?.error || fetchErr?.message || fetchErr);
        res.status(502).json({ success: false, error: 'Could not confirm the payment with Razorpay. Please retry.', code: 'PAY_LOOKUP_FAILED' });
        return;
      }
      const expectedPaise = Number(order.net_amount) * 100;
      const paidOk = payment?.order_id === gOrderId && ['captured', 'authorized'].includes(payment?.status);
      const amountOk = Number(payment?.amount) >= expectedPaise;
      if (!paidOk || !amountOk) {
        console.warn('[OrderVerify] payment/order mismatch', { orderId, gOrderId, paymentId: razorpayPaymentId, paidOk, amountOk });
        res.status(400).json({ success: false, error: 'This payment does not match the order.', code: 'PAY_ORDER_MISMATCH' });
        return;
      }
    }

    // Trigger Idempotent Fulfillment Service
    const fulfillment = await TestSeriesOrderService.fulfillOrder(
      order.id,
      gOrderId,
      String(razorpayPaymentId),
      'RAZORPAY'
    );

    // Payment receipt + ID card email (once per order; skipped for simulated dev orders)
    if (!isSimulated) {
      issueReceiptForTestSeriesOrder(order.id).catch(() => {});
    }

    res.json({
      success: true,
      message: fulfillment.message,
      data: fulfillment.order
    });
  } catch (err: any) {
    console.error('[OrderVerify Error]:', err?.message || err);
    res.status(500).json({ success: false, error: 'Payment confirmation failed. Please contact support if money was deducted.' });
  }
});

/**
 * POST /api/webhooks/razorpay (Server-to-Server Razorpay Webhook)
 * Signature verification, event validation, idempotency, and transactional fulfillment
 */
router.post('/webhooks/razorpay', async (req: Request, res: Response) => {
  try {
    const signature = req.headers['x-razorpay-signature'] as string;
    if (!signature) {
      res.status(400).json({ success: false, error: 'Missing Razorpay signature header.' });
      return;
    }

    const secret = process.env.RAZORPAY_WEBHOOK_SECRET || process.env.RAZORPAY_KEY_SECRET || '4ViOK1jEPrPtZPYcou4ut48V';

    // Get Raw Body for HMAC SHA256 Signature Verification
    let rawBodyStr: string;
    if (Buffer.isBuffer(req.body)) {
      rawBodyStr = req.body.toString('utf-8');
    } else if (typeof req.body === 'string') {
      rawBodyStr = req.body;
    } else {
      rawBodyStr = JSON.stringify(req.body);
    }

    // HMAC Signature Verification
    const expectedSignature = crypto
      .createHmac('sha256', secret)
      .update(rawBodyStr)
      .digest('hex');

    const signatureValid = signature.length === expectedSignature.length &&
      crypto.timingSafeEqual(Buffer.from(signature), Buffer.from(expectedSignature));

    if (!signatureValid) {
      console.warn('[Razorpay Webhook] Invalid webhook signature detected.');
      res.status(400).json({ success: false, error: 'Invalid webhook signature.' });
      return;
    }

    const payload = typeof req.body === 'string' || Buffer.isBuffer(req.body) 
      ? JSON.parse(rawBodyStr) 
      : req.body;

    const event = payload.event;
    console.log(`[Razorpay Webhook Received] Event=${event}`);

    // Supported Payment Success Events
    if (event === 'payment.captured' || event === 'order.paid') {
      const paymentEntity = payload.payload?.payment?.entity;
      const gatewayOrderId = paymentEntity?.order_id || payload.payload?.order?.entity?.id;
      const paymentId = paymentEntity?.id;
      const notes = paymentEntity?.notes || payload.payload?.order?.entity?.notes || {};

      let targetOrderId = notes.orderId;

      // Fallback: Lookup order by gateway_order_id
      // Installment orders are handled by /api/payments/webhook; acknowledge so Razorpay does not retry.
      if (notes.kind === 'installment') {
        res.json({ success: true, message: 'Installment payment handled by /api/payments/webhook.' });
        return;
      }

      if (!targetOrderId && gatewayOrderId) {
        const orderObj = await prisma.orders.findFirst({
          where: { gateway_order_id: gatewayOrderId }
        });
        if (orderObj) targetOrderId = orderObj.id;
      }

      if (!targetOrderId) {
        console.warn('[Razorpay Webhook] Order correlation failed for webhook event.', gatewayOrderId);
        res.status(404).json({ success: false, error: 'Order correlation failed for webhook event.' });
        return;
      }

      // Idempotent Fulfillment
      const fulfillment = await TestSeriesOrderService.fulfillOrder(
        targetOrderId,
        gatewayOrderId,
        paymentId,
        'RAZORPAY_WEBHOOK'
      );
      issueReceiptForTestSeriesOrder(targetOrderId).catch(() => {});

      res.json({
        success: true,
        message: 'Webhook processed idempotently.',
        alreadyFulfilled: fulfillment.alreadyFulfilled
      });
      return;
    } else if (event === 'payment.failed') {
      console.log('[Razorpay Webhook] Payment failed event received. No entitlement granted.');
      res.json({ success: true, message: 'Payment failed event acknowledged (No action required).' });
      return;
    }

    // Safely acknowledge unhandled events
    res.json({ success: true, message: `Event '${event}' acknowledged.` });
  } catch (err: any) {
    console.error('[Razorpay Webhook Error]:', err);
    res.status(500).json({ success: false, error: err.message });
  }
});

/**
 * GET /api/test-series/entitlements
 * Lists active entitlements for the authenticated student
 */
router.get('/entitlements', authenticate, async (req: AuthRequest, res: Response) => {
  try {
    const userId = req.user!.userId;
    const seriesId = req.query.seriesId as string | undefined;

    const entitlements = await EntitlementService.getUserEntitlements(userId, seriesId);
    res.json({ success: true, data: entitlements });
  } catch (err: any) {
    res.status(500).json({ success: false, error: err.message });
  }
});

/**
 * GET /api/test-series-purchase/my-tests
 * Ids of the tests that the student's purchases open
 */
router.get('/my-tests', authenticate, async (req: AuthRequest, res: Response) => {
  try {
    res.json({ success: true, data: await EntitlementService.getPurchasedQuizIds(req.user!.userId) });
  } catch (err: any) {
    res.status(500).json({ success: false, error: err.message });
  }
});

/**
 * GET /api/test-series-purchase/my-packages
 * The student's purchases, for their dashboard
 */
router.get('/my-packages', authenticate, async (req: AuthRequest, res: Response) => {
  try {
    res.json({ success: true, data: await EntitlementService.getPurchasedPackages(req.user!.userId) });
  } catch (err: any) {
    res.status(500).json({ success: false, error: err.message });
  }
});

/**
 * GET /api/test-series/quiz/:quizId/access
 * Canonical Quiz Access Status Check Endpoint
 */
router.get('/quiz/:quizId/access', authenticate, async (req: AuthRequest, res: Response) => {
  try {
    const quizId = req.params.quizId as string;
    const userId = req.user!.userId;

    const result = await EntitlementService.hasQuizAccess(userId, quizId);
    res.json({ success: true, data: result });
  } catch (err: any) {
    res.status(500).json({ success: false, error: err.message });
  }
});

export default router;
