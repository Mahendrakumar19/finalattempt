import { Router, Response } from 'express';
import crypto from 'crypto';
import { z } from 'zod';
import { v4 as uuidv4 } from 'uuid';
import { authenticate, optionalAuth, AuthRequest } from '../middleware/auth';
import { requireCounselor } from '../middleware/role';
import { razorpay } from '../services/razorpay';
import { lmsDB, db } from '../db';
import { prisma } from '../prisma';
import { sendBookOrderShippingEmail } from '../services/email';
import { issueReceipt } from '../services/receiptService';

const router = Router();

/**
 * Atomically grant both lms_enrollments and user_entitlements in a single Prisma transaction.
 * Prevents half-granted purchases if either write fails.
 */
async function grantCourseAccessAtomic(params: {
  userId: string;
  courseId: string;
  orderId: string;
  amountPaise: number;
}): Promise<{ lastEnrollment: any; courseTitle: string }> {
  const { userId, courseId, orderId, amountPaise } = params;
  let targetIds = [courseId];
  let courseTitle = courseId;

  const ts = await lmsDB.getTestSeriesById(courseId).catch(() => null);
  if (ts) {
    if (ts.title) courseTitle = ts.title;
    if (ts.id) targetIds.push(ts.id);
    if (ts.slug) targetIds.push(ts.slug);
  }
  const crs = await lmsDB.getCourseById(courseId).catch(() => null);
  if (crs) {
    if (crs.title) courseTitle = crs.title;
    if (crs.id) targetIds.push(crs.id);
    if (crs.slug) targetIds.push(crs.slug);
  }
  targetIds = Array.from(new Set(targetIds.filter(Boolean)));
  const amountRupees = Math.round(amountPaise / 100);

  const lastEnrollment = await prisma.$transaction(async (tx) => {
    let createdEnrollment: any = null;

    for (const sid of targetIds) {
      // Ensure parent lms_courses row exists so FKs on lms_enrollments & user_entitlements succeed
      const existingCourse = await tx.lms_courses.findUnique({ where: { id: sid } });
      if (!existingCourse) {
        const slugConflict = await tx.lms_courses.findUnique({ where: { slug: sid } });
        const safeSlug = slugConflict && slugConflict.id !== sid
          ? `${sid}-${Date.now().toString(36)}`
          : sid;
        await tx.lms_courses.create({
          data: {
            id: sid,
            title: courseTitle,
            slug: safeSlug,
            description: '',
            category: ts ? 'Test Series' : 'Course',
            fee: amountRupees,
            isPublished: true
          }
        });
      }

      const existingEnrollment = await tx.lms_enrollments.findFirst({
        where: { userId, courseId: sid }
      });
      if (!existingEnrollment) {
        createdEnrollment = await tx.lms_enrollments.create({
          data: {
            id: uuidv4(),
            userId,
            courseId: sid,
            paymentOrderId: orderId,
            paymentStatus: 'paid',
            amountPaid: amountRupees
          }
        });
      } else {
        createdEnrollment = existingEnrollment;
      }

      const existingEnt = await tx.user_entitlements.findFirst({
        where: { user_id: userId, series_id: sid, entitlement_type: 'FULL', status: 'ACTIVE' }
      });
      if (!existingEnt) {
        await tx.user_entitlements.create({
          data: {
            user_id: userId,
            series_id: sid,
            entitlement_type: 'FULL',
            max_sequence_number: 999,
            snapshot_max_sequence: 999,
            status: 'ACTIVE'
          }
        });
      }
    }

    return createdEnrollment;
  });

  return { lastEnrollment, courseTitle };
}

// Server-side price (in paise) of a test series or course, or null if the id matches neither.
async function getItemPricePaise(itemId: string): Promise<number | null> {
  const testSeries = await lmsDB.getTestSeriesById(itemId);
  if (testSeries) {
    const discounted = Number(testSeries.discountedPrice);
    const regular = Number(testSeries.price);
    const rupees = (discounted && discounted > 0) ? discounted : (regular || 0);
    return Math.round(rupees * 100);
  }
  const course = await lmsDB.getCourseById(itemId);
  if (course) {
    let rupees = 0;
    if (course.discountedPrice && Number(course.discountedPrice) > 0) {
      rupees = Number(course.discountedPrice);
    } else if (course.discount && Number(course.discount) > 0) {
      rupees = Number(course.discount);
    } else if (course.fee !== undefined && course.fee !== null) {
      rupees = typeof course.fee === 'string'
        ? (parseFloat(course.fee.replace(/[^0-9.]/g, '')) || 0)
        : (Number(course.fee) || 0);
    }
    return Math.round(rupees * 100);
  }
  return null;
}

const CreateOrderSchema = z.object({
  courseId: z.string().trim().min(1).optional(),
  amount: z.union([z.number(), z.string()]).optional(),
  currency: z.string().trim().min(3).max(5).optional().default('INR'),
  receipt: z.string().trim().max(100).optional(),
});

const VerifyPaymentSchema = z.object({
  razorpay_payment_id: z.string().trim().optional(),
  razorpay_order_id: z.string().trim().optional(),
  razorpay_signature: z.string().trim().optional(),
  razorpayPaymentId: z.string().trim().optional(),
  razorpayOrderId: z.string().trim().optional(),
  razorpaySignature: z.string().trim().optional(),
  courseId: z.string().trim().optional(),
});

// Create Razorpay Order (Supports Courses, TestSeries, and Custom Amounts)
// Endpoints: POST /api/payments/create-order & POST /api/create-order
router.post(['/create-order', '/create-order-direct'], optionalAuth, async (req: AuthRequest, res: Response) => {
  const parsed = CreateOrderSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ success: false, error: parsed.error.issues[0]?.message || 'Invalid order request.' });
    return;
  }
  const { courseId, amount: customAmount, currency, receipt: customReceipt } = parsed.data;

  try {
    let amount = 0;
    const itemPricePaise = courseId ? await getItemPricePaise(String(courseId)) : null;

    if (itemPricePaise !== null) {
      // A known course/test series is always charged its server-side price. A client-sent amount
      // must match it (in rupees or paise); partial plans go through /api/test-series/purchase.
      if (customAmount !== undefined && customAmount !== null && customAmount !== '') {
        const num = Number(customAmount);
        if (Math.round(num * 100) !== itemPricePaise && Math.round(num) !== itemPricePaise) {
          res.status(400).json({ success: false, error: 'Amount does not match the item price.', code: 'PAY_AMOUNT_MISMATCH' });
          return;
        }
      }
      amount = itemPricePaise;
    } else if (customAmount && Number(customAmount) > 0) {
      // No known item: a plain custom-amount order. It can never unlock a course in /verify.
      const num = Number(customAmount);
      amount = Math.round(num < 100 ? num * 100 : num);
    }

    if (!amount || amount < 100) {
      res.status(400).json({ success: false, error: 'Minimum order amount must be at least 100 paise (₹1.00).' });
      return;
    }

    // Bind the order to the item and buyer so /verify can only grant what was paid for.
    const notes: Record<string, string> = {};
    if (itemPricePaise !== null) notes.courseId = String(courseId);
    if (req.user?.userId) notes.userId = String(req.user.userId);

    const options = {
      amount, // in paise
      currency: currency.toUpperCase(),
      receipt: customReceipt || `receipt_order_${Date.now()}`,
      notes,
    };

    let order;
    try {
      order = await razorpay.orders.create(options);
    } catch (e: any) {
      console.warn('Razorpay API notice, using order fallback:', e.message);
      order = {
        id: `order_ts_${Date.now()}`,
        amount,
        currency: currency.toUpperCase()
      };
    }

    res.json({
      success: true,
      order_id: order.id,
      amount: order.amount,
      currency: order.currency,
      data: {
        id: order.id,
        order_id: order.id,
        amount: order.amount,
        currency: order.currency,
        key: process.env.RAZORPAY_KEY_ID || ''
      }
    });
  } catch (err: any) {
    console.error('Razorpay Order Creation Error:', err);
    res.status(500).json({ success: false, error: err.message || 'Failed to initiate checkout.' });
  }
});

// Verify signature and complete enrollment/payment (Idempotent)
// Endpoints: POST /api/payments/verify & POST /api/verify-payment
router.post(['/verify', '/verify-payment'], optionalAuth, async (req: AuthRequest, res: Response) => {
  const parsed = VerifyPaymentSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ success: false, error: parsed.error.issues[0]?.message || 'Invalid payment verification payload.' });
    return;
  }
  const {
    razorpay_payment_id,
    razorpay_order_id,
    razorpay_signature,
    razorpayPaymentId,
    razorpayOrderId,
    razorpaySignature,
    courseId
  } = parsed.data;

  const paymentId = razorpay_payment_id || razorpayPaymentId;
  const orderId = razorpay_order_id || razorpayOrderId;
  const signature = razorpay_signature || razorpaySignature;

  if (!paymentId || !orderId) {
    res.status(400).json({ success: false, error: 'Missing payment_id or order_id.' });
    return;
  }

  try {
    const key_secret = process.env.RAZORPAY_KEY_SECRET;

    // Verify HMAC-SHA256 signature
    const isMockOrder = (orderId.startsWith('order_ts_') || orderId.startsWith('order_sim_')) && process.env.NODE_ENV !== 'production';
    if (!isMockOrder) {
      if (!key_secret) {
        res.status(500).json({ success: false, error: 'Payment gateway secret is not configured on the server.' });
        return;
      }
      if (!signature) {
        res.status(400).json({ success: false, error: 'Payment signature is required for verification.', code: 'PAY_SIGNATURE_REQUIRED' });
        return;
      }
      const generated_signature = crypto
        .createHmac('sha256', key_secret)
        .update(orderId + '|' + paymentId)
        .digest('hex');

      if (generated_signature !== signature) {
        res.status(400).json({ success: false, error: 'Payment signature verification failed.', code: 'PAY_001' });
        return;
      }
    }

    // If courseId provided and user is authenticated, handle course/test series enrollment
    if (courseId && req.user?.userId) {
      const itemPricePaise = await getItemPricePaise(String(courseId));
      if (itemPricePaise === null) {
        res.status(404).json({ success: false, error: 'Course or test series not found.', code: 'PAY_ITEM_NOT_FOUND' });
        return;
      }

      // The signature only proves the payment belongs to this order. Check the order itself was
      // created for this item and buyer and actually paid the item price, so a payment for one
      // item (or a cheaper custom-amount order) cannot be replayed to unlock another.
      let amount = itemPricePaise;
      if (!isMockOrder) {
        let order: any;
        let payment: any;
        try {
          [order, payment] = await Promise.all([
            razorpay.orders.fetch(orderId),
            razorpay.payments.fetch(paymentId),
          ]);
        } catch (fetchErr: any) {
          console.error('Razorpay order/payment lookup failed:', fetchErr?.error || fetchErr);
          res.status(502).json({ success: false, error: 'Could not confirm the payment with Razorpay. Please retry.', code: 'PAY_LOOKUP_FAILED' });
          return;
        }

        const notes = order?.notes || {};
        if (notes.kind === 'installment') {
          res.status(400).json({ success: false, error: 'Installment payments are confirmed at /api/installments/verify.', code: 'PAY_INSTALLMENT_ORDER' });
          return;
        }
        const paidOk = payment?.order_id === orderId && ['captured', 'authorized'].includes(payment?.status);
        const itemOk = String(notes.courseId || '') === String(courseId);
        const userOk = !notes.userId || String(notes.userId) === String(req.user.userId);
        const amountOk = Number(order?.amount) >= itemPricePaise && Number(payment?.amount) >= itemPricePaise;

        if (!paidOk || !itemOk || !userOk || !amountOk) {
          console.warn('Payment/order mismatch on verify', {
            orderId, paymentId, courseId, userId: req.user.userId,
            paidOk, itemOk, userOk, amountOk,
          });
          res.status(400).json({ success: false, error: 'This payment does not match the selected course.', code: 'PAY_ORDER_MISMATCH' });
          return;
        }
        amount = Number(order.amount);
      }

      const { lastEnrollment, courseTitle } = await grantCourseAccessAtomic({
        userId: req.user.userId,
        courseId: String(courseId),
        orderId,
        amountPaise: amount
      });

      // Payment receipt + ID card email (once per order; the webhook may report the same payment)
      if (!isMockOrder) {
        issueReceipt({ userId: req.user.userId, orderId, paymentId, itemId: String(courseId), itemTitle: courseTitle, amountPaise: amount }).catch(() => {});
      }

      // Instant Telegram / Webhook Alert for Enrollment & Payment
      try {
        const { alertService } = await import('../services/alertService');
        alertService.notifyPaymentSuccess({
          studentEmail: req.user.email,
          courseTitle,
          amount,
          orderId
        }).catch(() => {});
      } catch (_) {}

      res.json({
        success: true,
        data: lastEnrollment || { courseId, userId: req.user.userId },
        message: 'Payment verified and enrollment successful with full test series access.'
      });
      return;
    }

    res.json({
      success: true,
      message: 'Payment signature verified successfully.',
      data: { orderId, paymentId }
    });
  } catch (err: any) {
    console.error('Razorpay Signature Verification Error:', err);
    res.status(500).json({ success: false, error: 'Payment confirmation process failed.' });
  }
});

// Razorpay Webhook for Course / Direct Payments (idempotent backup if browser tab closes)
// Endpoint: POST /api/payments/webhook
router.post('/webhook', async (req, res) => {
  try {
    const signature = req.headers['x-razorpay-signature'] as string | undefined;
    const webhookSecret = process.env.RAZORPAY_WEBHOOK_SECRET || process.env.RAZORPAY_KEY_SECRET;
    if (!webhookSecret) {
      res.status(500).json({ success: false, error: 'Webhook secret not configured.' });
      return;
    }
    if (!signature) {
      res.status(400).json({ success: false, error: 'Missing Razorpay webhook signature.' });
      return;
    }

    const rawBody = Buffer.isBuffer(req.body) ? req.body : Buffer.from(JSON.stringify(req.body || {}));
    const expectedSig = crypto.createHmac('sha256', webhookSecret).update(rawBody).digest('hex');
    if (expectedSig !== signature) {
      res.status(400).json({ success: false, error: 'Invalid webhook signature.' });
      return;
    }

    const event = Buffer.isBuffer(req.body) ? JSON.parse(rawBody.toString('utf8')) : req.body;
    const eventType = event?.event;

    // Installment orders have their own ledger; never treat them as a full course purchase.
    const eventNotes = event?.payload?.payment?.entity?.notes || event?.payload?.order?.entity?.notes || {};
    if (eventNotes?.kind === 'installment') {
      const { handleInstallmentWebhook } = await import('../services/installmentService');
      const result = await handleInstallmentWebhook(event, (req.headers['x-razorpay-event-id'] as string) || null);
      res.json({ success: true, result });
      return;
    }

    if (eventType === 'payment.captured' || eventType === 'order.paid') {
      const paymentEntity = event?.payload?.payment?.entity;
      const orderEntity = event?.payload?.order?.entity;
      const orderId = paymentEntity?.order_id || orderEntity?.id;
      const notes = paymentEntity?.notes || orderEntity?.notes || {};

      let courseId = notes?.courseId ? String(notes.courseId) : '';
      let userId = notes?.userId ? String(notes.userId) : '';
      const amountPaise = Number(paymentEntity?.amount || orderEntity?.amount || 0);

      if ((!courseId || !userId) && orderId) {
        try {
          const fetchedOrder: any = await razorpay.orders.fetch(orderId);
          courseId = courseId || String(fetchedOrder?.notes?.courseId || '');
          userId = userId || String(fetchedOrder?.notes?.userId || '');
        } catch (_) {}
      }

      if (courseId && userId && orderId) {
        const { courseTitle } = await grantCourseAccessAtomic({
          userId,
          courseId,
          orderId,
          amountPaise
        });
        issueReceipt({ userId, orderId, paymentId: paymentEntity?.id || null, itemId: courseId, itemTitle: courseTitle, amountPaise }).catch(() => {});
      }
    }

    res.json({ success: true });
  } catch (err: any) {
    console.error('Course Payment Webhook Error:', err);
    res.status(500).json({ success: false, error: err?.message || 'Webhook processing failed.' });
  }
});

// Create Razorpay Publication Order (Supports guest or authenticated checkout)
router.post('/create-publication-order', async (req, res) => {
  const { bookTitle, price, deliveryFee = 0 } = req.body;
  if (!bookTitle || price === undefined) {
    res.status(400).json({ success: false, error: 'bookTitle and price are required.' });
    return;
  }

  try {
    const totalAmountInPaise = Math.round((Number(price) + Number(deliveryFee)) * 100);
    if (totalAmountInPaise <= 0) {
      res.status(400).json({ success: false, error: 'Invalid publication pricing.' });
      return;
    }

    const options = {
      amount: totalAmountInPaise,
      currency: 'INR',
      receipt: `pub_order_${Date.now()}`
    };

    let order;
    try {
      order = await razorpay.orders.create(options);
    } catch (e: any) {
      order = {
        id: `order_sim_${Date.now()}`,
        amount: totalAmountInPaise,
        currency: 'INR'
      };
    }

    res.json({
      success: true,
      data: {
        id: order.id,
        amount: order.amount,
        currency: order.currency,
        key: process.env.RAZORPAY_KEY_ID || ''
      }
    });
  } catch (err: any) {
    console.error('Publication Order Creation Error:', err);
    res.status(500).json({ success: false, error: 'Failed to initiate publication checkout.' });
  }
});

// Verify Publication Payment Signature and Save Order Details
router.post('/verify-publication-order', async (req, res) => {
  const {
    razorpayPaymentId,
    razorpayOrderId,
    razorpaySignature,
    bookTitle,
    bookId,
    editionYear,
    language,
    price,
    deliveryFee,
    amount,
    shippingAddress
  } = req.body;

  if (!bookTitle || !shippingAddress || !shippingAddress.fullName || !shippingAddress.mobile) {
    res.status(400).json({ success: false, error: 'Missing shipping address details.' });
    return;
  }

  try {
    const key_secret = process.env.RAZORPAY_KEY_SECRET || '4ViOK1jEPrPtZPYcou4ut48V';
    
    if (razorpaySignature && razorpayOrderId && !razorpayOrderId.startsWith('order_sim_')) {
      const generated_signature = crypto
        .createHmac('sha256', key_secret)
        .update(razorpayOrderId + '|' + razorpayPaymentId)
        .digest('hex');

      if (generated_signature !== razorpaySignature) {
        res.status(400).json({ success: false, error: 'Payment signature verification failed.' });
        return;
      }
    }

    const orderRecord = await db.saveBookOrder({
      orderId: razorpayOrderId || `ORD-PUB-${Date.now()}`,
      paymentId: razorpayPaymentId || `PAY-${Date.now()}`,
      bookId,
      bookTitle,
      editionYear,
      language,
      price: Number(price) || Number(amount) || 0,
      deliveryFee: Number(deliveryFee) || 0,
      totalAmount: Number(amount) || 0,
      shippingAddress,
      paymentStatus: 'PAID',
      deliveryStatus: 'PROCESSING'
    });

    // Send confirmation email asynchronously
    sendBookOrderShippingEmail(orderRecord).catch(err => console.error('Order creation email notification error:', err));

    res.json({
      success: true,
      data: orderRecord,
      message: 'Publication order placed successfully.'
    });
  } catch (err: any) {
    console.error('Publication Signature Verification Error:', err);
    res.status(500).json({ success: false, error: 'Payment verification failed.' });
  }
});

// PUBLIC: Track Book Order by Order ID or Mobile Number
router.get('/track-order/:query', async (req, res) => {
  try {
    const query = req.params.query?.trim();
    if (!query) {
      return res.status(400).json({ success: false, error: 'Order ID or Mobile Number is required.' });
    }

    const allOrders = await db.getBookOrders();
    const cleanQ = query.toLowerCase();

    const matched = allOrders.filter((o: any) =>
      o.orderId?.toLowerCase() === cleanQ ||
      o.paymentId?.toLowerCase() === cleanQ ||
      o.customerMobile?.replace(/\D/g, '') === cleanQ.replace(/\D/g, '') ||
      o.id?.toLowerCase() === cleanQ
    );

    if (matched.length === 0) {
      return res.status(404).json({ success: false, error: 'No book orders found matching this Order ID or Mobile Number.' });
    }

    res.json({ success: true, data: matched });
  } catch (err: any) {
    res.status(500).json({ success: false, error: err.message });
  }
});

// ADMIN: Get All Book Orders
router.get('/admin/book-orders', authenticate, requireCounselor, async (req, res) => {
  try {
    const statusFilter = req.query.status as string | undefined;
    const orders = await db.getBookOrders(statusFilter);
    res.json({ success: true, data: orders });
  } catch (err: any) {
    res.status(500).json({ success: false, error: err.message });
  }
});

// ADMIN: Update Book Order Details & Shipping
router.put('/admin/book-orders/:id', authenticate, requireCounselor, async (req, res) => {
  try {
    const id = String(req.params.id);
    const ok = await db.updateBookOrder(id, req.body);

    // Send updated status email notification to customer if status/shipping changed
    if (ok) {
      const orders = await db.getBookOrders();
      const updatedOrder = orders.find((o: any) => o.id === id || o.orderId === id);
      if (updatedOrder) {
        sendBookOrderShippingEmail(updatedOrder).catch(err => console.error('Shipping update email error:', err));
      }
    }

    res.json({ success: ok });
  } catch (err: any) {
    res.status(500).json({ success: false, error: err.message });
  }
});

// ADMIN: Delete Book Order
router.delete('/admin/book-orders/:id', authenticate, requireCounselor, async (req, res) => {
  try {
    const id = String(req.params.id);
    const ok = await db.deleteBookOrder(id);
    res.json({ success: ok });
  } catch (err: any) {
    res.status(500).json({ success: false, error: err.message });
  }
});

export default router;
