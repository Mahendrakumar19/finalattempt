'use client';

import { useCallback, useEffect, useState } from 'react';
import { Search, Send, RefreshCw, Download, CheckCircle2, AlertTriangle, Eye } from 'lucide-react';

interface AdminReceipt {
  receiptNumber: string;
  orderId: string;
  paymentId: string | null;
  itemTitle: string;
  amountPaise: number;
  paidAt: string;
  emailSentAt: string | null;
  studentName: string | null;
  email: string | null;
  rollNumber: string | null;
  kind: 'full' | 'installment';
  status: 'paid' | 'void';
  method: string | null;
  methodLabel: string;
  installmentLabel: string | null;
  voidReason: string | null;
  meta?: { balancePaise?: number; internalRef?: string | null };
}

type KindFilter = '' | 'full' | 'installment';
const FILTERS: Array<{ id: KindFilter; label: string }> = [
  { id: '', label: 'Sab' },
  { id: 'full', label: 'Full payment' },
  { id: 'installment', label: 'Installment' },
];

interface Props {
  BACKEND_URL: string;
  getAdminAuthHeaders: () => Record<string, string>;
}

const inr = (paise: number) => '₹' + (paise / 100).toLocaleString('en-IN', { maximumFractionDigits: 2 });
const when = (iso: string) =>
  new Date(iso).toLocaleString('en-IN', { day: '2-digit', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit', hour12: true, timeZone: 'Asia/Kolkata' });

/** Admin: payment receipts list with search and "Resend email". */
export default function ReceiptsAdmin({ BACKEND_URL, getAdminAuthHeaders }: Props) {
  const [receipts, setReceipts] = useState<AdminReceipt[]>([]);
  const [query, setQuery] = useState('');
  const [kind, setKind] = useState<KindFilter>('');
  const [opening, setOpening] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [sending, setSending] = useState<string | null>(null);
  const [notice, setNotice] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  const load = useCallback(async (q: string, k: KindFilter) => {
    setLoading(true);
    setError(null);
    try {
      const res = await fetch(`${BACKEND_URL}/api/admin/receipts?q=${encodeURIComponent(q)}&kind=${k}&limit=200`, { headers: getAdminAuthHeaders() });
      const json = await res.json();
      if (!json?.success) throw new Error(json?.error || 'Could not load receipts.');
      setReceipts(json.data || []);
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setLoading(false);
    }
  }, [BACKEND_URL, getAdminAuthHeaders]);

  // Initial load, then search as the admin types (short delay)
  useEffect(() => {
    const t = setTimeout(() => { load(query, kind); }, query ? 350 : 0);
    return () => clearTimeout(t);
  }, [query, kind, load]);

  // Opens the receipt PDF in a new tab (fetched with the admin token, so it is not a public link)
  const view = async (r: AdminReceipt) => {
    setOpening(r.receiptNumber);
    const win = window.open('', '_blank');
    try {
      const res = await fetch(`${BACKEND_URL}/api/admin/receipts/${encodeURIComponent(r.receiptNumber)}.pdf`, { headers: getAdminAuthHeaders() });
      if (!res.ok) throw new Error('Receipt could not be opened.');
      const url = URL.createObjectURL(await res.blob());
      if (win) win.location.href = url; else window.open(url, '_blank');
      setTimeout(() => URL.revokeObjectURL(url), 60_000);
    } catch (err) {
      win?.close();
      setNotice({ type: 'err', text: `${r.receiptNumber}: ${(err as Error).message}` });
    } finally {
      setOpening(null);
    }
  };

  const resend = async (r: AdminReceipt) => {
    if (!r.email) {
      setNotice({ type: 'err', text: `${r.receiptNumber}: is student ka email address nahi hai.` });
      return;
    }
    if (!confirm(`Receipt ${r.receiptNumber} ka email dobara ${r.email} par bhejna hai?`)) return;
    setSending(r.receiptNumber);
    setNotice(null);
    try {
      const res = await fetch(`${BACKEND_URL}/api/admin/receipts/${encodeURIComponent(r.receiptNumber)}/resend`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', ...getAdminAuthHeaders() },
      });
      const json = await res.json();
      if (!json?.success) throw new Error(json?.error || 'Email could not be sent.');
      setNotice({ type: 'ok', text: `${r.receiptNumber}: email ${r.email} par bhej diya.` });
      setReceipts(prev => prev.map(x => (x.receiptNumber === r.receiptNumber ? { ...x, emailSentAt: new Date().toISOString() } : x)));
    } catch (err) {
      setNotice({ type: 'err', text: `${r.receiptNumber}: ${(err as Error).message}` });
    } finally {
      setSending(null);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row justify-between sm:items-center gap-4 bg-white dark:bg-slate-900 border border-slate-200 dark:border-white/10 p-5 rounded-3xl shadow-xs">
        <div>
          <h3 className="font-extrabold text-sm text-slate-900 dark:text-white">Payment Receipts</h3>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
            Har payment ki receipt: full payment aur har installment ki alag. Kisi student tak mail na pahuncha ho to Resend dabaiye.
          </p>
        </div>
        <div className="flex items-center gap-2">
          <div className="relative">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              value={query}
              onChange={e => setQuery(e.target.value)}
              placeholder="Naam, email, mobile, roll no., receipt ya order ID"
              className="pl-9 pr-3 py-2 w-72 max-w-full rounded-xl border border-slate-300 dark:border-white/15 bg-white dark:bg-slate-950 text-xs text-slate-900 dark:text-white"
            />
          </div>
          <button
            type="button"
            onClick={() => load(query, kind)}
            className="p-2 rounded-xl border border-slate-300 dark:border-white/15 text-slate-600 dark:text-slate-300 hover:border-amber-500 cursor-pointer"
            title="Refresh"
          >
            <RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin' : ''}`} />
          </button>
        </div>
      </div>

      <div className="flex flex-wrap gap-2">
        {FILTERS.map(f => (
          <button
            key={f.id || 'all'}
            type="button"
            onClick={() => setKind(f.id)}
            className={`px-4 py-2 rounded-full text-xs font-black border cursor-pointer transition-colors ${
              kind === f.id
                ? 'bg-slate-900 text-white border-slate-900 dark:bg-amber-500 dark:text-slate-950 dark:border-amber-500'
                : 'bg-white dark:bg-slate-900 text-slate-600 dark:text-slate-300 border-slate-200 dark:border-white/10 hover:border-amber-500'
            }`}
          >
            {f.label}
          </button>
        ))}
      </div>

      {notice && (
        <div className={`flex items-center gap-2 px-4 py-3 rounded-2xl text-xs font-bold border ${
          notice.type === 'ok'
            ? 'bg-emerald-500/10 text-emerald-700 dark:text-emerald-400 border-emerald-500/30'
            : 'bg-rose-500/10 text-rose-700 dark:text-rose-400 border-rose-500/30'
        }`}>
          {notice.type === 'ok' ? <CheckCircle2 className="w-4 h-4" /> : <AlertTriangle className="w-4 h-4" />}
          {notice.text}
        </div>
      )}

      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-white/10 rounded-3xl overflow-hidden">
        {error ? (
          <p className="p-6 text-xs text-rose-600">{error}</p>
        ) : !loading && receipts.length === 0 ? (
          <p className="p-6 text-xs text-slate-500">{query ? 'Is search se koi receipt nahi mili.' : 'Abhi tak koi receipt nahi bani.'}</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-xs">
              <thead className="bg-slate-50 dark:bg-white/5 text-slate-500 dark:text-slate-400 uppercase tracking-wider text-[10px]">
                <tr>
                  <th className="text-left px-4 py-3 font-black">Receipt</th>
                  <th className="text-left px-4 py-3 font-black">Student</th>
                  <th className="text-left px-4 py-3 font-black">Type</th>
                  <th className="text-left px-4 py-3 font-black">Program</th>
                  <th className="text-right px-4 py-3 font-black">Amount</th>
                  <th className="text-left px-4 py-3 font-black">Paid</th>
                  <th className="text-left px-4 py-3 font-black">Email</th>
                  <th className="px-4 py-3" />
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-white/5">
                {receipts.map(r => (
                  <tr key={r.receiptNumber} className={`text-slate-800 dark:text-slate-200 ${r.status === 'void' ? 'opacity-60' : ''}`}>
                    <td className="px-4 py-3">
                      <p className={`font-black text-amber-600 ${r.status === 'void' ? 'line-through' : ''}`}>{r.receiptNumber}</p>
                      <p className="text-[10px] text-slate-500 break-all">
                        {r.kind === 'installment' ? (r.meta?.internalRef || 'Installment') : r.orderId}
                      </p>
                    </td>
                    <td className="px-4 py-3">
                      <p className="font-bold">{r.studentName || '—'}</p>
                      <p className="text-[10px] text-slate-500">{r.email || 'No email'}{r.rollNumber ? ` · ${r.rollNumber}` : ''}</p>
                    </td>
                    <td className="px-4 py-3 whitespace-nowrap">
                      {r.kind === 'installment' ? (
                        <span className="inline-block px-2 py-0.5 rounded-full text-[10px] font-black bg-rose-900/10 text-rose-800 dark:bg-rose-400/15 dark:text-rose-300">INSTALLMENT</span>
                      ) : (
                        <span className="inline-block px-2 py-0.5 rounded-full text-[10px] font-black bg-slate-900/10 text-slate-700 dark:bg-white/10 dark:text-slate-200">FULL</span>
                      )}
                      {r.status === 'void' && (
                        <span className="ml-1 inline-block px-2 py-0.5 rounded-full text-[10px] font-black bg-rose-600 text-white" title={r.voidReason || ''}>VOID</span>
                      )}
                      <p className="text-[10px] text-slate-500 mt-1">{r.methodLabel}</p>
                    </td>
                    <td className="px-4 py-3 max-w-[240px]">
                      <p className="line-clamp-2">{r.itemTitle}</p>
                      {r.kind === 'installment' && (
                        <p className="text-[10px] font-bold text-rose-800 dark:text-rose-300 mt-0.5">
                          {r.installmentLabel}
                          {typeof r.meta?.balancePaise === 'number' ? ` · baki ${inr(r.meta.balancePaise)}` : ''}
                        </p>
                      )}
                    </td>
                    <td className="px-4 py-3 text-right font-black whitespace-nowrap">{inr(r.amountPaise)}</td>
                    <td className="px-4 py-3 whitespace-nowrap text-slate-500">{when(r.paidAt)}</td>
                    <td className="px-4 py-3 whitespace-nowrap">
                      {r.emailSentAt ? (
                        <span className="text-emerald-600 dark:text-emerald-400 font-bold">Sent · {when(r.emailSentAt)}</span>
                      ) : (
                        <span className="text-rose-600 dark:text-rose-400 font-bold">Not sent</span>
                      )}
                    </td>
                    <td className="px-4 py-3 text-right whitespace-nowrap">
                      <button
                        type="button"
                        onClick={() => view(r)}
                        disabled={opening === r.receiptNumber}
                        className="inline-flex items-center gap-1.5 px-3 py-2 mr-2 rounded-xl border border-slate-300 dark:border-white/15 hover:border-amber-500 disabled:opacity-50 text-[11px] font-black cursor-pointer"
                      >
                        {opening === r.receiptNumber ? <RefreshCw className="w-3.5 h-3.5 animate-spin" /> : <Eye className="w-3.5 h-3.5" />}
                        View
                      </button>
                      <button
                        type="button"
                        onClick={() => resend(r)}
                        disabled={sending === r.receiptNumber || r.status === 'void'}
                        className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-amber-500 hover:bg-amber-600 disabled:opacity-50 text-slate-950 text-[11px] font-black cursor-pointer whitespace-nowrap"
                      >
                        {sending === r.receiptNumber ? <RefreshCw className="w-3.5 h-3.5 animate-spin" /> : <Send className="w-3.5 h-3.5" />}
                        Resend
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        {loading && receipts.length === 0 && !error && (
          <p className="p-6 text-xs text-slate-500 flex items-center gap-2"><Download className="w-4 h-4 animate-pulse" /> Loading receipts...</p>
        )}
      </div>
    </div>
  );
}
