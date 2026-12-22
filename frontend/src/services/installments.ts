// Student-side installment API (/api/installments) + the Razorpay checkout helper.
import { loadRazorpay } from '@/utils/loadRazorpay';

const getBackendUrl = () => {
  if (process.env.NEXT_PUBLIC_BACKEND_URL) return process.env.NEXT_PUBLIC_BACKEND_URL;
  if (typeof window !== 'undefined') return `http://${window.location.hostname || 'localhost'}:5000`;
  return 'http://127.0.0.1:5000';
};
export const BACKEND_URL = getBackendUrl();

export interface ApiResult<T> { success: boolean; data?: T; error?: string; code?: string }

async function call<T>(path: string, accessToken: string | null | undefined, init?: { method?: string; body?: unknown }): Promise<ApiResult<T>> {
  try {
    const res = await fetch(`${BACKEND_URL}/api/installments${path}`, {
      method: init?.method || 'GET',
      headers: {
        'Content-Type': 'application/json',
        ...(accessToken ? { Authorization: `Bearer ${accessToken}` } : {}),
      },
      credentials: 'include',
      body: init?.body === undefined ? undefined : JSON.stringify(init.body),
    });
    return await res.json();
  } catch {
    return { success: false, error: 'Server se connect nahi ho paya. Internet check karke dobara try karein.' };
  }
}

export interface ScheduleRow { seqNo: number; amountPaise: number; dueDate: string }
export interface Quote {
  itemId: string; itemType: 'course' | 'test_series'; title: string; fullPricePaise: number;
  installmentsOffered: boolean; months: number | null; schedule: ScheduleRow[]; policyVersion: string; graceDays: number;
}
export interface OrderInfo { paymentId: string; orderId: string; amount: number; currency: string; key: string; title: string }
export interface InstallmentRow { id: string; seqNo: number; amount: number; paidAmount: number; dueDate: string; originalDueDate: string | null; status: 'due' | 'partial' | 'paid' | 'waived' | 'cancelled'; paidAt: string | null }
export interface PaymentRow {
  id: string; amount: number; method: string; status: string; receiptNo: string | null; referenceNo: string | null;
  receivedOn: string | null; capturedAt: string | null; note: string | null; voidedAt: string | null; voidReason: string | null;
  allocations: { installmentId: string; amount: number }[];
  collectedBy?: string | null; razorpayPaymentId?: string | null;
}
export interface Plan {
  id: string; userId: string; itemType: 'course' | 'test_series'; itemId: string; itemTitle: string;
  status: 'pending_first' | 'active' | 'completed' | 'suspended' | 'cancelled'; paymentMode: string;
  totalAmount: number; installmentCount: number; startDate: string; paid: number; waived: number; balance: number;
  nextDue: { installmentId: string; seqNo: number; dueDate: string; amountDue: number; overdueDays: number } | null;
  suspension: { reason: string; since: string } | null;
  installments: InstallmentRow[]; payments: PaymentRow[];
}
export interface Receipt {
  receiptNo: string; status: string; date: string; amount: number; method: string; referenceNo: string | null; razorpayPaymentId: string | null;
  student: { fullName: string; email: string; mobile: string | null; rollNumber: string | null };
  program: string; programFee: number; paidToDate: number; balance: number; appliedTo: { installment: number; amount: number }[];
}
export interface NotificationItem { id: string; type: string; title: string; message: string; actionUrl: string | null; read: boolean; createdAt: string }

export const getQuote = (itemId: string) => call<Quote>(`/quote/${encodeURIComponent(itemId)}`, null);
export const startPlan = (token: string, itemId: string, policyVersion: string) =>
  call<{ planId: string; order: OrderInfo }>('/plans', token, { method: 'POST', body: { itemId, acceptPolicy: true, policyVersion } });
export const createOrder = (token: string, planId: string, amountRupees?: number) =>
  call<OrderInfo>(`/plans/${planId}/order`, token, { method: 'POST', body: amountRupees ? { amount: amountRupees } : {} });
export const verifyPayment = (token: string, r: { razorpay_order_id: string; razorpay_payment_id: string; razorpay_signature: string }) =>
  call<{ alreadyApplied: boolean; planId: string; receiptNo: string }>('/verify', token, { method: 'POST', body: r });
export const getMyPlans = (token: string) => call<Plan[]>('/me', token);
export const getReceipt = (token: string, paymentId: string) => call<Receipt>(`/receipts/${paymentId}`, token);
export const getMyNotifications = (token: string) => call<{ unread: number; items: NotificationItem[] }>('/notifications/me', token);
export const markMyNotificationsRead = (token: string, id?: string) => call('/notifications/me/read', token, { method: 'POST', body: id ? { id } : {} });

export const rupees = (paise: number) => {
  const r = (paise || 0) / 100;
  return '₹' + r.toLocaleString('en-IN', { minimumFractionDigits: r % 1 ? 2 : 0, maximumFractionDigits: 2 });
};
export const fmtDate = (ymd: string | null | undefined) => {
  if (!ymd) return '—';
  const [y, m, d] = ymd.slice(0, 10).split('-').map(Number);
  return new Date(y, m - 1, d).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' });
};

/**
 * Opens Razorpay for an installment order and confirms it on the server.
 * Resolves with the receipt number, or rejects with a message the student can read.
 */
export async function payWithRazorpay(token: string, order: OrderInfo, prefill: { name?: string; email?: string; contact?: string }): Promise<string> {
  const loaded = await loadRazorpay();
  if (!loaded) throw new Error('Razorpay load nahi hua. Internet check karke dobara try karein.');
  return new Promise((resolve, reject) => {
    const rzp = new (window as unknown as { Razorpay: new (o: unknown) => { open: () => void; on: (e: string, cb: (r: { error?: { description?: string } }) => void) => void } }).Razorpay({
      key: order.key,
      amount: order.amount,
      currency: order.currency,
      name: 'Final Attempt',
      description: `${order.title} — installment`,
      image: 'https://finalattemptias.com/favicon.png',
      order_id: order.orderId,
      prefill,
      theme: { color: '#1e3a8a' },
      handler: async (resp: { razorpay_order_id: string; razorpay_payment_id: string; razorpay_signature: string }) => {
        const v = await verifyPayment(token, resp);
        if (v.success && v.data) resolve(v.data.receiptNo);
        else reject(new Error(v.error || 'Payment confirm nahi hua. Agar paisa kat gaya hai to kuch der mein apne-aap update ho jayega.'));
      },
      modal: { ondismiss: () => reject(new Error('Payment cancel kiya gaya.')) },
    });
    rzp.on('payment.failed', r => reject(new Error(r?.error?.description || 'Payment fail ho gaya.')));
    rzp.open();
  });
}
