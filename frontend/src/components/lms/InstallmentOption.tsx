'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { CalendarClock, ShieldAlert } from 'lucide-react';
import { getQuote, startPlan, payWithRazorpay, rupees, fmtDate, type Quote } from '@/services/installments';

interface Props {
  itemId: string;
  accessToken: string | null;
  isAuthenticated: boolean;
  user?: { fullName?: string; email?: string; mobile?: string } | null;
  loginHref: string;
  onEnrolled: () => void;
}

/**
 * "Pay in monthly installments" option for a course or test series checkout.
 * Shows nothing when the program does not offer installments.
 */
export default function InstallmentOption({ itemId, accessToken, isAuthenticated, user, loginHref, onEnrolled }: Props) {
  const [quote, setQuote] = useState<Quote | null>(null);
  const [open, setOpen] = useState(false);
  const [agreed, setAgreed] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [done, setDone] = useState('');

  useEffect(() => {
    let alive = true;
    getQuote(itemId).then(r => { if (alive && r.success && r.data?.installmentsOffered) setQuote(r.data); });
    return () => { alive = false; };
  }, [itemId]);

  if (!quote) return null;
  const first = quote.schedule[0];

  const pay = async () => {
    if (!isAuthenticated || !accessToken) { window.location.href = loginHref; return; }
    setError(''); setBusy(true);
    try {
      const r = await startPlan(accessToken, itemId, quote.policyVersion);
      if (!r.success || !r.data) throw new Error(r.error || 'Installment plan shuru nahi ho paya.');
      const receiptNo = await payWithRazorpay(accessToken, r.data.order, { name: user?.fullName, email: user?.email, contact: user?.mobile });
      setDone(receiptNo);
      onEnrolled();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Payment fail ho gaya.');
    } finally {
      setBusy(false);
    }
  };

  if (done) {
    return (
      <div className="p-4 bg-emerald-50 border border-emerald-200 rounded-2xl text-emerald-800 text-xs font-semibold space-y-1">
        <p>Pehli kist mil gayi. Course access chalu ho gaya hai.</p>
        <p className="text-[11px] font-medium">Receipt: {done}. Agli kist ki date aur Pay Now aapke dashboard mein hain.</p>
        <Link href="/student/dashboard#installments" className="underline">Installments dekhein</Link>
      </div>
    );
  }

  return (
    <div className="rounded-2xl border border-blue-200 dark:border-blue-900 bg-blue-50/60 dark:bg-blue-950/30 p-4 space-y-3 text-xs">
      <button type="button" onClick={() => setOpen(o => !o)} className="w-full flex items-center justify-between gap-3 text-left">
        <span className="flex items-center gap-2 font-bold text-slate-900 dark:text-white">
          <CalendarClock className="w-4 h-4 text-blue-700 dark:text-blue-300" />
          {quote.months} monthly installments mein pay karein
        </span>
        <span className="font-black text-blue-800 dark:text-blue-200 whitespace-nowrap">{rupees(first.amountPaise)}/mo</span>
      </button>
      <p className="text-[11px] text-slate-600 dark:text-slate-300">Koi extra fee nahi. Total wahi {rupees(quote.fullPricePaise)}.</p>

      {open && (
        <div className="space-y-3">
          <table className="w-full text-[11px]">
            <thead>
              <tr className="text-slate-500 dark:text-slate-400 text-left">
                <th className="py-1 font-semibold">Kist</th><th className="py-1 font-semibold">Due date</th><th className="py-1 font-semibold text-right">Amount</th>
              </tr>
            </thead>
            <tbody>
              {quote.schedule.map(r => (
                <tr key={r.seqNo} className="border-t border-blue-100 dark:border-blue-900 text-slate-800 dark:text-slate-200">
                  <td className="py-1.5">#{r.seqNo}</td>
                  <td className="py-1.5">{r.seqNo === 1 ? 'Aaj' : fmtDate(r.dueDate)}</td>
                  <td className="py-1.5 text-right font-bold">{rupees(r.amountPaise)}</td>
                </tr>
              ))}
            </tbody>
          </table>

          <label className="flex gap-2 items-start text-[11px] text-slate-700 dark:text-slate-300 cursor-pointer">
            <input type="checkbox" checked={agreed} onChange={e => setAgreed(e.target.checked)} className="mt-0.5 accent-blue-700" />
            <span>
              Main samajhta/samajhti hoon ki kist ki due date ke {quote.graceDays} din baad tak payment na hone par course ka poora access
              (videos, PDFs, live class, tests) ruk jayega, aur payment hote hi apne-aap wapas khul jayega. Mera progress safe rahega.{' '}
              <Link href="/refund-policy" target="_blank" className="underline">Refund policy</Link> ·{' '}
              <Link href="/terms" target="_blank" className="underline">Terms</Link>
            </span>
          </label>

          {error && (
            <div className="p-2.5 bg-red-50 border border-red-200 rounded-xl flex gap-2 text-red-700">
              <ShieldAlert className="w-4 h-4 shrink-0" /><span>{error}</span>
            </div>
          )}

          <button
            type="button"
            onClick={pay}
            disabled={busy || !agreed}
            className="w-full inline-flex items-center justify-center px-4 py-3 bg-blue-800 text-white font-bold rounded-xl hover:bg-blue-900 transition-colors disabled:opacity-50 disabled:cursor-not-allowed"
          >
            {busy ? <span className="w-4 h-4 border-2 border-white/30 border-t-white rounded-full animate-spin" />
              : isAuthenticated ? `Pay ${rupees(first.amountPaise)} & enroll` : 'Login karke installment chunein'}
          </button>
        </div>
      )}
    </div>
  );
}
