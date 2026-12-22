'use client';

import { useCallback, useEffect, useState } from 'react';
import { Bell, CalendarClock, CheckCircle2, AlertTriangle, Lock, Receipt as ReceiptIcon, X, Printer } from 'lucide-react';
import {
  getMyPlans, createOrder, payWithRazorpay, getReceipt, getMyNotifications, markMyNotificationsRead,
  rupees, fmtDate, type Plan, type Receipt, type NotificationItem,
} from '@/services/installments';

const METHOD_LABEL: Record<string, string> = {
  razorpay: 'Online (Razorpay)', cash: 'Cash', upi_direct: 'UPI', bank_transfer: 'Bank transfer', cheque: 'Cheque', other: 'Other',
};

function statusBadge(plan: Plan) {
  if (plan.status === 'suspended') return { label: 'Access ruka hua', cls: 'bg-red-100 text-red-700 border-red-200', Icon: Lock };
  if (plan.status === 'completed') return { label: 'Poori fees jama', cls: 'bg-emerald-100 text-emerald-700 border-emerald-200', Icon: CheckCircle2 };
  if (plan.status === 'pending_first') return { label: 'Pehli kist baki', cls: 'bg-amber-100 text-amber-800 border-amber-200', Icon: AlertTriangle };
  if (plan.nextDue && plan.nextDue.overdueDays > 0) return { label: `${plan.nextDue.overdueDays} din overdue`, cls: 'bg-orange-100 text-orange-700 border-orange-200', Icon: AlertTriangle };
  return { label: 'On track', cls: 'bg-blue-100 text-blue-700 border-blue-200', Icon: CalendarClock };
}

interface Props {
  accessToken: string;
  user?: { fullName?: string; email?: string; mobile?: string } | null;
}

/** Student dashboard: installment plans, Pay Now (any amount), payment history, receipts, reminders. */
export default function MyInstallments({ accessToken, user }: Props) {
  const [plans, setPlans] = useState<Plan[] | null>(null);
  const [notes, setNotes] = useState<{ unread: number; items: NotificationItem[] }>({ unread: 0, items: [] });
  const [showNotes, setShowNotes] = useState(false);
  const [busyPlan, setBusyPlan] = useState<string | null>(null);
  const [customFor, setCustomFor] = useState<string | null>(null);
  const [customAmount, setCustomAmount] = useState('');
  const [message, setMessage] = useState<{ kind: 'ok' | 'err'; text: string } | null>(null);
  const [expanded, setExpanded] = useState<string | null>(null);
  const [receipt, setReceipt] = useState<Receipt | null>(null);

  const load = useCallback(async () => {
    const [p, n] = await Promise.all([getMyPlans(accessToken), getMyNotifications(accessToken)]);
    setPlans(p.success && p.data ? p.data.filter(Boolean) : []);
    if (n.success && n.data) setNotes(n.data);
  }, [accessToken]);

  useEffect(() => { const t = setTimeout(load, 0); return () => clearTimeout(t); }, [load]);

  const pay = async (plan: Plan, amountRupees?: number) => {
    setMessage(null); setBusyPlan(plan.id);
    try {
      const o = await createOrder(accessToken, plan.id, amountRupees);
      if (!o.success || !o.data) throw new Error(o.error || 'Payment shuru nahi ho paya.');
      const receiptNo = await payWithRazorpay(accessToken, o.data, { name: user?.fullName, email: user?.email, contact: user?.mobile });
      setMessage({ kind: 'ok', text: `Payment mil gaya. Receipt: ${receiptNo}` });
      setCustomFor(null); setCustomAmount('');
      await load();
    } catch (e) {
      setMessage({ kind: 'err', text: e instanceof Error ? e.message : 'Payment fail ho gaya.' });
    } finally {
      setBusyPlan(null);
    }
  };

  const openReceipt = async (paymentId: string) => {
    const r = await getReceipt(accessToken, paymentId);
    if (r.success && r.data) setReceipt(r.data);
    else setMessage({ kind: 'err', text: r.error || 'Receipt nahi mili.' });
  };

  const openNotes = async () => {
    setShowNotes(s => !s);
    if (notes.unread > 0) {
      await markMyNotificationsRead(accessToken);
      setNotes(n => ({ unread: 0, items: n.items.map(i => ({ ...i, read: true })) }));
    }
  };

  if (plans === null) return null;
  if (plans.length === 0 && notes.items.length === 0) return null;

  return (
    <section id="installments" className="space-y-4">
      <div className="flex items-center justify-between gap-3">
        <h2 className="text-lg font-heading font-black text-[var(--text-color,#0f172a)] flex items-center gap-2">
          <CalendarClock className="w-5 h-5 text-blue-700" /> Meri fees / installments
        </h2>
        <button type="button" onClick={openNotes} className="relative p-2 rounded-xl border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800" aria-label="Notifications">
          <Bell className="w-4 h-4 text-slate-600 dark:text-slate-300" />
          {notes.unread > 0 && (
            <span className="absolute -top-1 -right-1 min-w-[18px] h-[18px] px-1 rounded-full bg-red-600 text-white text-[10px] font-black flex items-center justify-center">{notes.unread}</span>
          )}
        </button>
      </div>

      {showNotes && (
        <div className="rounded-2xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 divide-y divide-slate-100 dark:divide-slate-800 max-h-72 overflow-auto">
          {notes.items.length === 0 ? <p className="p-4 text-xs text-slate-500">Koi notification nahi.</p> : notes.items.map(n => (
            <div key={n.id} className="p-3 text-xs">
              <p className="font-bold text-slate-900 dark:text-white">{n.title}</p>
              <p className="text-slate-600 dark:text-slate-300 mt-0.5">{n.message}</p>
              <p className="text-[10px] text-slate-400 mt-1">{new Date(n.createdAt).toLocaleString('en-IN')}</p>
            </div>
          ))}
        </div>
      )}

      {message && (
        <div className={`p-3 rounded-xl text-xs font-semibold border ${message.kind === 'ok' ? 'bg-emerald-50 border-emerald-200 text-emerald-800' : 'bg-red-50 border-red-200 text-red-700'}`}>{message.text}</div>
      )}

      {plans.map(plan => {
        const badge = statusBadge(plan);
        const pct = plan.totalAmount ? Math.round((plan.paid / plan.totalAmount) * 100) : 0;
        const canPay = plan.balance > 0 && plan.status !== 'cancelled';
        return (
          <div key={plan.id} className={`rounded-2xl border p-4 space-y-3 bg-white dark:bg-slate-900 ${plan.status === 'suspended' ? 'border-red-300' : 'border-slate-200 dark:border-slate-700'}`}>
            <div className="flex flex-wrap items-start justify-between gap-2">
              <div>
                <p className="text-sm font-black text-slate-900 dark:text-white">{plan.itemTitle}</p>
                <p className="text-[11px] text-slate-500">{plan.itemType === 'test_series' ? 'Test Series' : 'Course'} · {plan.installmentCount} kist · Total {rupees(plan.totalAmount)}</p>
              </div>
              <span className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-full border text-[10px] font-black uppercase ${badge.cls}`}>
                <badge.Icon className="w-3 h-3" /> {badge.label}
              </span>
            </div>

            <div>
              <div className="h-2 rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden">
                <div className="h-full bg-emerald-500" style={{ width: `${pct}%` }} />
              </div>
              <div className="flex justify-between text-[11px] mt-1 text-slate-600 dark:text-slate-300">
                <span>Jama: <b>{rupees(plan.paid)}</b></span>
                <span>Baki: <b>{rupees(plan.balance)}</b></span>
              </div>
            </div>

            {plan.status === 'suspended' && (
              <p className="text-xs text-red-700 bg-red-50 border border-red-200 rounded-xl p-2.5">
                Kist {plan.nextDue ? `#${plan.nextDue.seqNo}` : ''} 7 din se zyada baki hai, isliye course access abhi ruka hai. Payment karte hi access turant wapas khul jayega. Aapka progress safe hai.
              </p>
            )}

            {plan.nextDue && canPay && (
              <div className="flex flex-wrap items-center gap-2">
                <div className="text-xs text-slate-700 dark:text-slate-200 mr-auto">
                  Agli kist #{plan.nextDue.seqNo}: <b>{rupees(plan.nextDue.amountDue)}</b> · due {fmtDate(plan.nextDue.dueDate)}
                </div>
                <button type="button" disabled={busyPlan === plan.id} onClick={() => pay(plan)}
                  className="px-4 py-2 rounded-xl bg-blue-800 hover:bg-blue-900 text-white text-xs font-bold disabled:opacity-50">
                  {busyPlan === plan.id ? 'Processing…' : `Pay ${rupees(plan.nextDue.amountDue)}`}
                </button>
                {plan.status !== 'pending_first' && (
                  <button type="button" onClick={() => setCustomFor(customFor === plan.id ? null : plan.id)}
                    className="px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-600 text-xs font-bold text-slate-700 dark:text-slate-200">
                    Dusri amount
                  </button>
                )}
              </div>
            )}

            {customFor === plan.id && (
              <div className="flex flex-wrap items-center gap-2 text-xs">
                <span className="text-slate-500">₹</span>
                <input type="number" min={100} max={plan.balance / 100} value={customAmount} onChange={e => setCustomAmount(e.target.value)}
                  placeholder={`100 – ${plan.balance / 100}`}
                  className="w-36 px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-800 text-slate-900 dark:text-white" />
                <button type="button" disabled={!Number(customAmount) || busyPlan === plan.id} onClick={() => pay(plan, Number(customAmount))}
                  className="px-4 py-2 rounded-xl bg-blue-800 text-white font-bold disabled:opacity-50">Pay</button>
                <span className="text-[11px] text-slate-500">Amount sabse purani baki kist mein lagegi.</span>
              </div>
            )}

            <button type="button" onClick={() => setExpanded(expanded === plan.id ? null : plan.id)} className="text-[11px] font-bold text-blue-700 dark:text-blue-300 underline">
              {expanded === plan.id ? 'Details band karein' : 'Saari kist aur payment history'}
            </button>

            {expanded === plan.id && (
              <div className="grid md:grid-cols-2 gap-3">
                <table className="w-full text-[11px]">
                  <thead><tr className="text-left text-slate-500"><th className="py-1">Kist</th><th>Due</th><th className="text-right">Amount</th><th className="text-right">Jama</th><th className="text-right">Status</th></tr></thead>
                  <tbody>
                    {plan.installments.map(i => (
                      <tr key={i.id} className="border-t border-slate-100 dark:border-slate-800 text-slate-800 dark:text-slate-200">
                        <td className="py-1.5">#{i.seqNo}</td><td>{fmtDate(i.dueDate)}</td><td className="text-right">{rupees(i.amount)}</td>
                        <td className="text-right">{rupees(i.paidAmount)}</td>
                        <td className="text-right capitalize">{i.status === 'due' ? 'baki' : i.status === 'partial' ? 'aadha' : i.status === 'paid' ? 'paid' : i.status}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
                <div className="space-y-1.5">
                  {plan.payments.length === 0 ? <p className="text-[11px] text-slate-500">Abhi koi payment nahi.</p> : plan.payments.map(p => (
                    <div key={p.id} className={`flex items-center justify-between gap-2 text-[11px] border rounded-xl px-2.5 py-1.5 ${p.status === 'voided' ? 'opacity-50 line-through' : ''} border-slate-200 dark:border-slate-700`}>
                      <span>{fmtDate(p.receivedOn)} · {METHOD_LABEL[p.method] || p.method}</span>
                      <span className="font-bold">{rupees(p.amount)}</span>
                      {p.status === 'captured' && p.receiptNo && (
                        <button type="button" onClick={() => openReceipt(p.id)} className="inline-flex items-center gap-1 text-blue-700 dark:text-blue-300 font-bold">
                          <ReceiptIcon className="w-3 h-3" /> {p.receiptNo}
                        </button>
                      )}
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>
        );
      })}

      {receipt && <ReceiptModal receipt={receipt} onClose={() => setReceipt(null)} />}
    </section>
  );
}

/** Plain printable receipt. The final design comes later; the data is all here. */
export function ReceiptModal({ receipt, onClose }: { receipt: Receipt; onClose: () => void }) {
  return (
    <div className="fixed inset-0 z-50 bg-black/60 flex items-center justify-center p-4 print:bg-white print:p-0" onClick={onClose}>
      <div className="w-full max-w-md bg-white text-slate-900 rounded-2xl p-6 space-y-3 text-xs print:shadow-none print:rounded-none" onClick={e => e.stopPropagation()}>
        <div className="flex items-start justify-between">
          <div>
            <p className="text-base font-black">Final Attempt</p>
            <p className="text-[11px] text-slate-500">Payment receipt</p>
          </div>
          <button type="button" onClick={onClose} className="print:hidden" aria-label="Close"><X className="w-4 h-4" /></button>
        </div>
        <table className="w-full">
          <tbody>
            {[
              ['Receipt no.', receipt.receiptNo + (receipt.status === 'voided' ? ' (VOID)' : '')],
              ['Date', fmtDate(receipt.date)],
              ['Student', `${receipt.student.fullName}${receipt.student.rollNumber ? ` (${receipt.student.rollNumber})` : ''}`],
              ['Email', receipt.student.email],
              ['Program', receipt.program],
              ['Amount', rupees(receipt.amount)],
              ['Method', METHOD_LABEL[receipt.method] || receipt.method],
              ...(receipt.referenceNo ? [['Reference', receipt.referenceNo]] : []),
              ...(receipt.razorpayPaymentId ? [['Razorpay ID', receipt.razorpayPaymentId]] : []),
              ['Applied to', receipt.appliedTo.map(a => `Kist #${a.installment}: ${rupees(a.amount)}`).join(', ') || '—'],
              ['Program fee', rupees(receipt.programFee)],
              ['Paid to date', rupees(receipt.paidToDate)],
              ['Balance', rupees(receipt.balance)],
            ].map(([k, v]) => (
              <tr key={k} className="border-t border-slate-100"><td className="py-1.5 text-slate-500 w-28">{k}</td><td className="py-1.5 font-semibold">{v}</td></tr>
            ))}
          </tbody>
        </table>
        <button type="button" onClick={() => window.print()} className="print:hidden w-full inline-flex items-center justify-center gap-2 py-2.5 rounded-xl bg-slate-900 text-white font-bold">
          <Printer className="w-4 h-4" /> Print / Save PDF
        </button>
      </div>
    </div>
  );
}
