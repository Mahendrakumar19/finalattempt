import { Router, Response } from 'express';
import crypto from 'crypto';
import { authenticate, optionalAuth, AuthRequest } from '../middleware/auth';
import { razorpay } from '../services/razorpay';
import { lmsDB, db } from '../db';
import { sendBookOrderShippingEmail } from '../services/email';

const router = Router();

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

// Create Razorpay Order (Supports Courses, TestSeries, and Custom Amounts)
// Endpoints: POST /api/payments/create-order & POST /api/create-order
router.post(['/create-order', '/create-order-direct'], optionalAuth, async (req: AuthRequest, res: Response) => {
  const { courseId, amount: customAmount, currency = 'INR', receipt: customReceipt } = req.body;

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
        key: process.env.RAZORPAY_KEY_ID || 'rzp_test_TTzBxGpMqc0rAD'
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
  const {
    razorpay_payment_id,
    razorpay_order_id,
    razorpay_signature,
    razorpayPaymentId,
    razorpayOrderId,
    razorpaySignature,
    courseId
  } = req.body;

  const paymentId = razorpay_payment_id || razorpayPaymentId;
  const orderId = razorpay_order_id || razorpayOrderId;
  const signature = razorpay_signature || razorpaySignature;

  if (!paymentId || !orderId) {
    res.status(400).json({ success: false, error: 'Missing payment_id or order_id.' });
    return;
  }

  try {
    const key_secret = process.env.RAZORPAY_KEY_SECRET || '4ViOK1jEPrPtZPYcou4ut48V';

    // Verify HMAC-SHA256 signature
    const isMockOrder = (orderId.startsWith('order_ts_') || orderId.startsWith('order_sim_')) && process.env.NODE_ENV !== 'production';
    if (!isMockOrder) {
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

      let targetIds = [courseId];
      try {
        const ts = await lmsDB.getTestSeriesById(courseId);
        if (ts) {
          if (ts.id) targetIds.push(ts.id);
          if (ts.slug) targetIds.push(ts.slug);
        }
        const crs = await lmsDB.getCourseById(courseId);
        if (crs) {
          if (crs.id) targetIds.push(crs.id);
          if (crs.slug) targetIds.push(crs.slug);
        }
      } catch (_) {}
      targetIds = Array.from(new Set(targetIds.filter(Boolean)));

      let lastEnrollment: any = null;
      for (const sid of targetIds) {
        const alreadyEnrolled = await lmsDB.isEnrolled(req.user.userId, sid);
        if (!alreadyEnrolled) {
          lastEnrollment = await lmsDB.createEnrollment(req.user.userId, sid, orderId, amount);
        }

        // Grant active entitlement in user_entitlements
        try {
          const { prisma } = await import('../prisma');
          const userEntitlementsDelegate = (prisma as any).user_entitlements;
          if (userEntitlementsDelegate) {
            const existingEnt = await userEntitlementsDelegate.findFirst({
              where: { user_id: req.user.userId, series_id: sid, entitlement_type: 'FULL', status: 'ACTIVE' }
            });
            if (!existingEnt) {
              await userEntitlementsDelegate.create({
                data: {
                  user_id: req.user.userId,
                  series_id: sid,
                  entitlement_type: 'FULL',
                  max_sequence_number: 999,
                  snapshot_max_sequence: 999,
                  status: 'ACTIVE'
                }
              });
            }
          }
        } catch (_) {}
      }

      // Instant Telegram / Webhook Alert for Enrollment & Payment
      try {
        const { alertService } = await import('../services/alertService');
        alertService.notifyPaymentSuccess({
          studentEmail: req.user.email,
          courseTitle: lastEnrollment?.title || courseId,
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
        key: process.env.RAZORPAY_KEY_ID || 'rzp_test_TTzBxGpMqc0rAD'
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
router.get('/admin/book-orders', async (req, res) => {
  try {
    const statusFilter = req.query.status as string | undefined;
    const orders = await db.getBookOrders(statusFilter);
    res.json({ success: true, data: orders });
  } catch (err: any) {
    res.status(500).json({ success: false, error: err.message });
  }
});

// ADMIN: Update Book Order Details & Shipping
router.put('/admin/book-orders/:id', async (req, res) => {
  try {
    const { id } = req.params;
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
router.delete('/admin/book-orders/:id', async (req, res) => {
  try {
    const { id } = req.params;
    const ok = await db.deleteBookOrder(id);
    res.json({ success: ok });
  } catch (err: any) {
    res.status(500).json({ success: false, error: err.message });
  }
});

export default router;
