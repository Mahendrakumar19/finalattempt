import Razorpay from 'razorpay';

const key_id = process.env.RAZORPAY_KEY_ID || '';
const key_secret = process.env.RAZORPAY_KEY_SECRET || '';

if (process.env.NODE_ENV === 'production' && (!key_id || !key_secret)) {
  throw new Error('FATAL: RAZORPAY_KEY_ID and RAZORPAY_KEY_SECRET must be set in production.');
}

export const razorpay = new Razorpay({
  key_id: key_id || 'rzp_test_unconfigured',
  key_secret: key_secret || 'unconfigured_dev_secret',
});
