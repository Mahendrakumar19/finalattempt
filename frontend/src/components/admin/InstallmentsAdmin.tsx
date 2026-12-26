'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import { Bell, CalendarClock, Download, Plus, RefreshCw, Search, Settings2, X, Receipt as ReceiptIcon } from 'lucide-react';
import { adminHeaders, warnIfRefused } from '@/utils/adminAuth';
import { ReceiptModal } from '@/components/lms/MyInstallments';
import type { Plan, Receipt } from '@/services/installments';
import { notify } from '@/utils/notify';

const BACKEND_URL = process.env.NEXT_PUBLIC_BACKEND_URL || 'http://localhost:5000';
const API = `${BACKEND_URL}/api/installments`;
const INPUT = 'w-full px-3 py-2.5 bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 text-slate-900 dark:text-white rounded-xl outline-none text-xs focus:border-blue-600';
const BTN = 'inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-xl text-xs font-bold transition-colors disabled:opacity-50';
const METHODS = [
  { id: 'cash', label: 'Cash' }, { id: 'upi_direct', label: 'UPI (direct)' }, { id: 'bank_transfer', label: 'Bank transfer' },
  { id: 'cheque', label: 'Cheque' }, { id: 'other', label: 'Other' },
];
const METHOD_LABEL: Record<string, string> = { razorpay: 'Razorpay', cash: 'Cash', upi_direct: 'UPI', bank_transfer: 'Bank', cheque: 'Cheque', other: 'Other' };
const STATUS_CLS: Record<string, string> = {
  pending_first: 'bg-amber-100 text-amber-800', active: 'bg-blue-100 text-blue-700', suspended: 'bg-red-100 text-red-700',
  completed: 'bg-emerald-100 text-emerald-700', cancelled: 'bg-slate-200 text-slate-600',
};

const rupees = (paise: number) => {
  const r = (Number(paise) || 0) / 100;
  return '₹' + r.toLocaleString('en-IN', { minimumFractionDigits: r % 1 ? 2 : 0, maximumFractionDigits: 2 });
};
const today = () => new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Kolkata' }).format(new Date());

async function api<T = unknown>(path: string, init?: { method?: string; body?: unknown }): Promise<{ success: boolean; data?: T; error?: string }> {
  try {
    const res = await fetch(`${API}${path}`, {
      method: init?.method || 'GET',
      headers: { 'Content-Type': 'application/json', ...adminHeaders() },
      body: init?.body === undefined ? undefined : JSON.stringify(init.body),
    });
    warnIfRefused(res.status);
    return await res.json();
  } catch {
    return { success: false, error: 'Server could not be reached.' };
  }
}

interface ListRow {
  id: string; student: { fullName: string; email: string; mobile: string | null; rollNumber: string | null };
  itemType: string; itemTitle: string; status: string; paymentMode: string; totalAmount: number; paid: number; balance: number;
  installmentCount: number; nextDue: string | null; nextAmount: number | null;
}
interface Item { id: string; type: 'course' | 'test_series'; title: string; pricePaise: number; duration: string | null; installmentMonths: number | null; suggestedMonths: number | null }
type AdminPlan = Plan & {
  user: { id: string; fullName: string; email: string; mobile: string | null; rollNumber: string | null } | null;
  reminders: { reminder_type: string; channel: string; status: string; sent_at: string; error: string | null; seq_no: number }[];
  audit: { action: string; old_value: string | null; new_value: string | null; created_at: string; admin_name: string | null }[];
  suspensions: { reason: string; suspended_at: string; restored_at: string | null; restore_reason: string | null }[];
  accessOverride: boolean;
};

export default function InstallmentsAdmin() {
  const [view, setView] = useState<'plans' | 'payments' | 'settings'>('plans');
  const [status, setStatus] = useState<{ schemaReady: boolean; cron: boolean; suspension: boolean } | null>(null);
  const [summary, setSummary] = useState<Record<string, number>>({});
  const [rows, setRows] = useState<ListRow[]>([]);
  const [filters, setFilters] = useState({ q: '', status: '', mode: '', overdue: false, dueWithinDays: '' });
  const [loading, setLoading] = useState(false);
  const [openPlanId, setOpenPlanId] = useState<string | null>(null);
  const [showEnrol, setShowEnrol] = useState(false);
  const [items, setItems] = useState<Item[]>([]);
  const [notes, setNotes] = useState<{ unread: number; items: { id: string; title: string; message: string; createdAt: string }[] }>({ unread: 0, items: [] });
  const [showNotes, setShowNotes] = useState(false);

  const loadList = useCallback(async () => {
    setLoading(true);
    const p = new URLSearchParams();
    if (filters.q) p.set('q', filters.q);
    if (filters.status) p.set('status', filters.status);
    if (filters.mode) p.set('mode', filters.mode);
    if (filters.overdue) p.set('overdue', 'true');
    if (filters.dueWithinDays) p.set('dueWithinDays', filters.dueWithinDays);
    const r = await api<{ summary: Record<string, number>; plans: ListRow[] }>(`/admin/plans?${p}`);
    if (r.success && r.data) { setRows(r.data.plans); setSummary(r.data.summary); }
    setLoading(false);
  }, [filters]);

  const loadItems = useCallback(async () => {
    const r = await api<Item[]>('/admin/items');
    if (r.success && r.data) setItems(r.data);
  }, []);

  const loadNotes = useCallback(async () => {
    const r = await api<typeof notes>('/admin/notifications');
    if (r.success && r.data) setNotes(r.data);
  }, []);

  useEffect(() => {
    api<{ schemaReady: boolean; cron: boolean; suspension: boolean }>('/admin/status').then(r => { if (r.success && r.data) setStatus(r.data); });
    const t = setTimeout(() => { loadItems(); loadNotes(); }, 0);
    return () => clearTimeout(t);
  }, [loadItems, loadNotes]);

  useEffect(() => {
    if (!status?.schemaReady) return;
    const t = setTimeout(loadList, 0);
    return () => clearTimeout(t);
  }, [status, loadList]);

  if (status && !status.schemaReady) {
    return (
      <div className="p-6 rounded-2xl border border-amber-300 bg-amber-50 text-amber-900 text-sm space-y-2">
        <p className="font-black">Installment system abhi set up nahi hai</p>
        <p>Server par ek baar <code className="px-1 bg-white rounded break-all">backend/migrations/2027_01_installments.sql</code> chalana hai (DB backup ke baad). Uske baad ye page kaam karega.</p>
      </div>
    );
  }

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-xl font-black text-slate-900 dark:text-white flex items-center gap-2"><CalendarClock className="w-5 h-5 text-blue-700" /> Installments</h2>
          <p className="text-[11px] text-slate-500">
            Reminders: {status?.cron ? 'ON' : 'OFF (INSTALLMENT_CRON)'} · Auto-suspend after 7 days: {status?.suspension ? 'ON' : 'OFF'}
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          {(['plans', 'payments', 'settings'] as const).map(v => (
            <button key={v} type="button" onClick={() => setView(v)} className={`${BTN} ${view === v ? 'bg-blue-800 text-white' : 'bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200'}`}>
              {v === 'plans' ? 'Students & plans' : v === 'payments' ? 'Collections' : 'Course settings'}
            </button>
          ))}
          <button type="button" onClick={async () => { setShowNotes(s => !s); if (notes.unread) { await api('/admin/notifications/read', { method: 'POST', body: {} }); setNotes(n => ({ ...n, unread: 0 })); } }}
            className={`${BTN} relative bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200`} aria-label="Notifications">
            <Bell className="w-4 h-4" />
            {notes.unread > 0 && <span className="absolute -top-1 -right-1 min-w-[18px] h-[18px] px-1 rounded-full bg-red-600 text-white text-[10px] font-black flex items-center justify-center">{notes.unread}</span>}
          </button>
          <button type="button" onClick={() => setShowEnrol(true)} className={`${BTN} bg-emerald-600 hover:bg-emerald-700 text-white`}><Plus className="w-4 h-4" /> Add student (offline)</button>
        </div>
      </div>

      {showNotes && (
        <div className="rounded-2xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 max-h-80 overflow-auto divide-y divide-slate-100 dark:divide-slate-800">
          {notes.items.length === 0 ? <p className="p-4 text-xs text-slate-500">No notifications.</p> : notes.items.map(n => (
            <div key={n.id} className="p-3 text-xs">
              <p className="font-bold text-slate-900 dark:text-white">{n.title}</p>
              <p className="text-slate-600 dark:text-slate-300">{n.message}</p>
              <p className="text-[10px] text-slate-400">{new Date(n.createdAt).toLocaleString('en-IN')}</p>
            </div>
          ))}
        </div>
      )}

      {view === 'plans' && (
        <>
          <div className="grid grid-cols-2 md:grid-cols-5 gap-3">
            {([
              { label: 'Aaj due', value: String(summary.due_today ?? 0), onClick: () => setFilters(f => ({ ...f, dueWithinDays: '0', overdue: false, status: '' })) },
              { label: 'Overdue', value: String(summary.overdue_plans ?? 0), onClick: () => setFilters(f => ({ ...f, overdue: true, dueWithinDays: '', status: '' })) },
              { label: 'Suspended', value: String(summary.suspended ?? 0), onClick: () => setFilters(f => ({ ...f, status: 'suspended', overdue: false, dueWithinDays: '' })) },
              { label: 'Is mahine collection', value: rupees(summary.collected_this_month), onClick: undefined },
              { label: 'Kul baki (outstanding)', value: rupees(summary.outstanding), onClick: undefined },
            ] as { label: string; value: string; onClick?: () => void }[]).map(card => (
              <button key={card.label} type="button" disabled={!card.onClick} onClick={card.onClick}
                className="text-left p-3 rounded-2xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 disabled:cursor-default">
                <p className="text-[10px] uppercase font-bold text-slate-500">{card.label}</p>
                <p className="text-lg font-black text-slate-900 dark:text-white">{card.value}</p>
              </button>
            ))}
          </div>

          <div className="flex flex-wrap gap-2 items-center">
            <div className="relative flex-1 min-w-[200px]">
              <Search className="w-4 h-4 absolute left-3 top-2.5 text-slate-400" />
              <input className={`${INPUT} pl-9`} placeholder="Naam, email, mobile, roll no." value={filters.q} onChange={e => setFilters(f => ({ ...f, q: e.target.value }))} />
            </div>
            <select className={`${INPUT} w-auto`} value={filters.status} onChange={e => setFilters(f => ({ ...f, status: e.target.value }))}>
              <option value="">All status</option><option value="pending_first">Pehli kist baki</option><option value="active">Active</option>
              <option value="suspended">Suspended</option><option value="completed">Completed</option><option value="cancelled">Cancelled</option>
            </select>
            <select className={`${INPUT} w-auto`} value={filters.mode} onChange={e => setFilters(f => ({ ...f, mode: e.target.value }))}>
              <option value="">Online + offline</option><option value="online">Online</option><option value="offline">Offline</option><option value="mixed">Mixed</option>
            </select>
            <select className={`${INPUT} w-auto`} value={filters.dueWithinDays} onChange={e => setFilters(f => ({ ...f, dueWithinDays: e.target.value }))}>
              <option value="">Any due date</option><option value="0">Due today</option><option value="7">Due in 7 days</option><option value="30">Due in 30 days</option>
            </select>
            <label className="text-xs flex items-center gap-1.5 text-slate-700 dark:text-slate-200"><input type="checkbox" checked={filters.overdue} onChange={e => setFilters(f => ({ ...f, overdue: e.target.checked }))} /> Overdue</label>
            <button type="button" onClick={loadList} className={`${BTN} bg-slate-100 dark:bg-slate-800`}><RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin' : ''}`} /></button>
          </div>

          <div className="overflow-x-auto rounded-2xl border border-slate-200 dark:border-slate-700">
            <table className="w-full text-xs">
              <thead className="bg-slate-50 dark:bg-slate-800 text-slate-500 text-left">
                <tr><th className="p-3">Student</th><th className="p-3">Program</th><th className="p-3">Status</th><th className="p-3 text-right">Total</th><th className="p-3 text-right">Jama</th><th className="p-3 text-right">Baki</th><th className="p-3">Agli kist</th><th className="p-3">Mode</th></tr>
              </thead>
              <tbody>
                {rows.length === 0 && <tr><td colSpan={8} className="p-6 text-center text-slate-500">{loading ? 'Loading…' : 'Koi plan nahi mila.'}</td></tr>}
                {rows.map(r => (
                  <tr key={r.id} onClick={() => setOpenPlanId(r.id)} className="border-t border-slate-100 dark:border-slate-800 hover:bg-blue-50/50 dark:hover:bg-slate-800/50 cursor-pointer text-slate-800 dark:text-slate-200">
                    <td className="p-3"><p className="font-bold">{r.student.fullName}</p><p className="text-[10px] text-slate-500">{r.student.mobile || r.student.email}</p></td>
                    <td className="p-3">{r.itemTitle}<p className="text-[10px] text-slate-500">{r.itemType === 'test_series' ? 'Test series' : 'Course'} · {r.installmentCount} kist</p></td>
                    <td className="p-3"><span className={`px-2 py-0.5 rounded-full text-[10px] font-black uppercase ${STATUS_CLS[r.status] || ''}`}>{r.status.replace('_', ' ')}</span></td>
                    <td className="p-3 text-right">{rupees(r.totalAmount)}</td>
                    <td className="p-3 text-right text-emerald-700">{rupees(r.paid)}</td>
                    <td className="p-3 text-right font-bold">{rupees(r.balance)}</td>
                    <td className="p-3">{r.nextDue ? <>{r.nextDue}<p className={`text-[10px] ${r.nextDue < today() ? 'text-red-600 font-bold' : 'text-slate-500'}`}>{rupees(r.nextAmount || 0)}</p></> : '—'}</td>
                    <td className="p-3 capitalize">{r.paymentMode}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </>
      )}

      {view === 'payments' && <CollectionsView />}
      {view === 'settings' && <SettingsView items={items} reload={loadItems} />}

      {showEnrol && <EnrolModal items={items} onClose={() => setShowEnrol(false)} onDone={id => { setShowEnrol(false); loadList(); setOpenPlanId(id); }} />}
      {openPlanId && <PlanDrawer planId={openPlanId} onClose={() => { setOpenPlanId(null); loadList(); }} />}
    </div>
  );
}

// ── Plan drawer ─────────────────────────────────────────────────────────────

function PlanDrawer({ planId, onClose }: { planId: string; onClose: () => void }) {
  const [plan, setPlan] = useState<AdminPlan | null>(null);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const [pay, setPay] = useState({ amount: '', method: 'cash', receivedOn: today(), referenceNo: '', note: '' });
  const [resched, setResched] = useState<{ count: string; firstDueDate: string; note: string } | null>(null);
  const [receipt, setReceipt] = useState<Receipt | null>(null);
  const [tab, setTab] = useState<'installments' | 'payments' | 'reminders' | 'audit'>('installments');

  const load = useCallback(async () => {
    const r = await api<AdminPlan>(`/admin/plans/${planId}`);
    if (r.success && r.data) setPlan(r.data);
    else setMsg({ ok: false, text: r.error || 'Could not load the plan.' });
  }, [planId]);
  useEffect(() => { const t = setTimeout(load, 0); return () => clearTimeout(t); }, [load]);

  const act = async (path: string, body: unknown, okText: string) => {
    setBusy(true); setMsg(null);
    const r = await api(path, { method: 'POST', body });
    setBusy(false);
    setMsg(r.success ? { ok: true, text: okText } : { ok: false, text: r.error || 'Failed.' });
    if (r.success) await load();
    return r.success;
  };
  const askNote = (what: string) => {
    const n = window.prompt(`${what}\n\nReason / note (zaroori):`);
    return n && n.trim().length >= 3 ? n.trim() : null;
  };

  const addPayment = async () => {
    const amount = Number(pay.amount);
    if (!amount || amount <= 0) { setMsg({ ok: false, text: 'Amount daaliye.' }); return; }
    if (!window.confirm(`${rupees(amount * 100)} ${METHOD_LABEL[pay.method]} se ${plan?.user?.fullName} ke account mein add karein?`)) return;
    const ok = await act(`/admin/plans/${planId}/payments`, {
      amount, method: pay.method, receivedOn: pay.receivedOn, referenceNo: pay.referenceNo || undefined, note: pay.note || undefined,
    }, 'Payment add ho gaya.');
    if (ok) setPay({ amount: '', method: 'cash', receivedOn: today(), referenceNo: '', note: '' });
  };

  const openReceipt = async (paymentId: string) => {
    const r = await api<Receipt>(`/admin/receipts/${paymentId}`);
    if (r.success && r.data) setReceipt(r.data);
  };

  return (
    <div className="fixed inset-0 z-50 bg-black/50 flex justify-end" onClick={onClose}>
      <div className="w-full max-w-3xl h-full overflow-auto bg-white dark:bg-slate-950 p-5 space-y-4 text-xs" onClick={e => e.stopPropagation()}>
        <div className="flex items-start justify-between gap-3">
          <div>
            <p className="text-base font-black text-slate-900 dark:text-white">{plan?.user?.fullName || '…'}</p>
            <p className="text-slate-500">{plan?.user?.email} · {plan?.user?.mobile || 'no mobile'}{plan?.user?.rollNumber ? ` · ${plan.user.rollNumber}` : ''}</p>
            <p className="text-slate-700 dark:text-slate-300 mt-1 font-semibold">{plan?.itemTitle}</p>
          </div>
          <button type="button" onClick={onClose}><X className="w-5 h-5" /></button>
        </div>

        {msg && <div className={`p-2.5 rounded-xl border ${msg.ok ? 'bg-emerald-50 border-emerald-200 text-emerald-800' : 'bg-red-50 border-red-200 text-red-700'}`}>{msg.text}</div>}

        {plan && (
          <>
            <div className="grid grid-cols-2 md:grid-cols-4 gap-2">
              {[['Status', plan.status.replace('_', ' ')], ['Total', rupees(plan.totalAmount)], ['Jama', rupees(plan.paid)], ['Baki', rupees(plan.balance)]].map(([k, v]) => (
                <div key={k} className="p-2.5 rounded-xl bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-800">
                  <p className="text-[10px] uppercase text-slate-500 font-bold">{k}</p><p className="font-black text-slate-900 dark:text-white capitalize">{v}</p>
                </div>
              ))}
            </div>
            {plan.nextDue && (
              <p className="text-slate-700 dark:text-slate-300">Agli kist #{plan.nextDue.seqNo}: <b>{rupees(plan.nextDue.amountDue)}</b> · due {plan.nextDue.dueDate}{plan.nextDue.overdueDays > 0 ? ` · ${plan.nextDue.overdueDays} din overdue` : ''}</p>
            )}

            {plan.status !== 'cancelled' && plan.balance > 0 && (
              <div className="p-3 rounded-2xl border border-emerald-200 bg-emerald-50/60 dark:bg-emerald-950/20 space-y-2">
                <p className="font-black text-emerald-900 dark:text-emerald-200">Payment add karein (koi bhi amount)</p>
                <div className="grid grid-cols-2 md:grid-cols-5 gap-2">
                  <input className={INPUT} type="number" min={1} step="0.01" placeholder="Amount ₹" value={pay.amount} onChange={e => setPay(p => ({ ...p, amount: e.target.value }))} />
                  <select className={INPUT} value={pay.method} onChange={e => setPay(p => ({ ...p, method: e.target.value }))}>
                    {METHODS.map(m => <option key={m.id} value={m.id}>{m.label}</option>)}
                  </select>
                  <input className={INPUT} type="date" max={today()} value={pay.receivedOn} onChange={e => setPay(p => ({ ...p, receivedOn: e.target.value }))} />
                  <input className={INPUT} placeholder={pay.method === 'cash' ? 'Reference (optional)' : 'UTR / cheque no. *'} value={pay.referenceNo} onChange={e => setPay(p => ({ ...p, referenceNo: e.target.value }))} />
                  <input className={INPUT} placeholder="Note" value={pay.note} onChange={e => setPay(p => ({ ...p, note: e.target.value }))} />
                </div>
                <button type="button" disabled={busy} onClick={addPayment} className={`${BTN} bg-emerald-600 text-white`}>Add payment</button>
                <p className="text-[10px] text-slate-500">Amount sabse purani baki kist mein lagegi. Receipt number apne-aap banega. Max: {rupees(plan.balance)}.</p>
              </div>
            )}

            <div className="flex flex-wrap gap-2">
              <button type="button" disabled={busy} className={`${BTN} bg-slate-100 dark:bg-slate-800`} onClick={() => act(`/admin/plans/${planId}/remind`, {}, 'Reminder bhej diya.')}>Reminder bhejo</button>
              {plan.status !== 'cancelled' && plan.status !== 'completed' && plan.balance > 0 && (
                <button type="button" disabled={busy} className={`${BTN} bg-violet-100 text-violet-800`}
                  onClick={() => setResched(r => r ? null : { count: String(plan.installmentCount), firstDueDate: '', note: '' })}>Kist ki ginti badlo</button>
              )}
              {plan.status === 'pending_first' && !plan.accessOverride && (
                <button type="button" disabled={busy} className={`${BTN} bg-blue-100 text-blue-800`} onClick={() => { const n = askNote('Pehli kist poori hone se pehle access dena'); if (n) act(`/admin/plans/${planId}/grant-access`, { note: n }, 'Access de diya.'); }}>Abhi access do</button>
              )}
              {plan.status !== 'suspended' && plan.status !== 'cancelled' && (
                <button type="button" disabled={busy} className={`${BTN} bg-red-100 text-red-700`} onClick={() => { const n = askNote('Access manually suspend karna'); if (n) act(`/admin/plans/${planId}/suspend`, { note: n }, 'Suspend kar diya.'); }}>Suspend</button>
              )}
              {plan.status === 'suspended' && (
                <button type="button" disabled={busy} className={`${BTN} bg-emerald-100 text-emerald-800`} onClick={() => { const n = askNote('Access restore karna'); if (n) act(`/admin/plans/${planId}/restore`, { note: n }, 'Restore kar diya.'); }}>Restore</button>
              )}
              {plan.status !== 'cancelled' && plan.status !== 'completed' && (
                <button type="button" disabled={busy} className={`${BTN} bg-slate-200 text-slate-700`} onClick={() => { const n = askNote('Plan cancel karna (access band ho jayega)'); if (n && window.confirm('Plan cancel karein? Access band ho jayega.')) act(`/admin/plans/${planId}/cancel`, { note: n }, 'Plan cancel ho gaya.'); }}>Cancel plan</button>
              )}
            </div>

            {resched && (() => {
              const settled = plan.installments.filter(i => i.status === 'paid' || i.status === 'waived').length;
              const openRows = plan.installments.filter(i => i.status === 'due' || i.status === 'partial');
              const openTotal = openRows.reduce((s, i) => s + i.amount, 0);
              const openPaid = openRows.reduce((s, i) => s + i.paidAmount, 0);
              const n = Number(resched.count);
              const parts = n - settled;
              const earliest = openRows.map(i => i.dueDate).sort()[0];
              const valid = Number.isInteger(n) && parts >= 1 && n <= 36;
              return (
                <div className="p-3 rounded-2xl border border-violet-200 bg-violet-50/60 dark:bg-violet-950/20 space-y-2">
                  <p className="font-black text-violet-900 dark:text-violet-200">Is student ki kist ki ginti badlo</p>
                  <p className="text-slate-600 dark:text-slate-300">
                    Abhi {plan.installmentCount} kist. {settled} paid/waived wali waise hi rahengi. Baki {rupees(openTotal)}
                    {openPaid > 0 ? ` (jisme se ${rupees(openPaid)} pehle aa chuka hai)` : ''} nayi kiston mein baraabar bantega.
                  </p>
                  <div className="grid grid-cols-1 md:grid-cols-3 gap-2">
                    <label className="space-y-1"><span className="text-slate-500">Kul kist (naya)</span>
                      <input className={INPUT} type="number" min={settled + 1} max={36} value={resched.count} onChange={e => setResched(r => r && ({ ...r, count: e.target.value }))} /></label>
                    <label className="space-y-1"><span className="text-slate-500">Agli kist ki date (khali = {earliest || '—'})</span>
                      <input className={INPUT} type="date" value={resched.firstDueDate} onChange={e => setResched(r => r && ({ ...r, firstDueDate: e.target.value }))} /></label>
                    <label className="space-y-1"><span className="text-slate-500">Reason *</span>
                      <input className={INPUT} placeholder="e.g. student ne request kiya" value={resched.note} onChange={e => setResched(r => r && ({ ...r, note: e.target.value }))} /></label>
                  </div>
                  {valid
                    ? <p className="text-violet-900 dark:text-violet-200">Nayi {parts} kist: har ek lagbhag <b>{rupees(Math.floor(openTotal / 100 / parts) * 100)}</b>, har mahine, {resched.firstDueDate || earliest} se. Total fees wahi {rupees(plan.totalAmount)}.</p>
                    : <p className="text-red-600">Kul kist {settled + 1} se 36 ke beech honi chahiye.</p>}
                  <div className="flex gap-2">
                    <button type="button" disabled={busy || !valid || resched.note.trim().length < 3} className={`${BTN} bg-violet-700 text-white`}
                      onClick={async () => {
                        if (!window.confirm(`${plan.user?.fullName} ka plan ${plan.installmentCount} se ${n} kist mein badlein?`)) return;
                        const ok = await act(`/admin/plans/${planId}/reschedule`, { installmentCount: n, firstDueDate: resched.firstDueDate || undefined, note: resched.note.trim() }, `Plan ab ${n} kist ka hai.`);
                        if (ok) setResched(null);
                      }}>Save</button>
                    <button type="button" className={`${BTN} bg-slate-100 dark:bg-slate-800`} onClick={() => setResched(null)}>Cancel</button>
                  </div>
                </div>
              );
            })()}

            <div className="flex gap-1 border-b border-slate-200 dark:border-slate-800">
              {(['installments', 'payments', 'reminders', 'audit'] as const).map(t => (
                <button key={t} type="button" onClick={() => setTab(t)} className={`px-3 py-2 font-bold capitalize ${tab === t ? 'border-b-2 border-blue-700 text-blue-800 dark:text-blue-300' : 'text-slate-500'}`}>{t}</button>
              ))}
            </div>

            {tab === 'installments' && (
              <table className="w-full">
                <thead className="text-left text-slate-500"><tr><th className="py-1">#</th><th>Due</th><th className="text-right">Amount</th><th className="text-right">Jama</th><th>Status</th><th></th></tr></thead>
                <tbody>
                  {plan.installments.map(i => (
                    <tr key={i.id} className="border-t border-slate-100 dark:border-slate-800 text-slate-800 dark:text-slate-200">
                      <td className="py-2">{i.seqNo}</td>
                      <td>{i.dueDate}{i.originalDueDate ? <span className="text-[10px] text-slate-400"> (pehle {i.originalDueDate})</span> : null}</td>
                      <td className="text-right">{rupees(i.amount)}</td><td className="text-right">{rupees(i.paidAmount)}</td>
                      <td className="capitalize">{i.status}</td>
                      <td className="text-right space-x-2 whitespace-nowrap">
                        {(i.status === 'due' || i.status === 'partial') && (
                          <>
                            <button type="button" className="text-blue-700 underline" onClick={() => {
                              const d = window.prompt('Nayi due date (YYYY-MM-DD):', i.dueDate);
                              if (!d) return; const n = askNote('Due date badalna'); if (n) act(`/admin/installments/${i.id}/due-date`, { dueDate: d, note: n }, 'Due date badal di.');
                            }}>Date badlo</button>
                            <button type="button" className="text-amber-700 underline" onClick={() => {
                              const n = askNote(`Kist #${i.seqNo} ka baki ${rupees(i.amount - i.paidAmount)} maaf (waive) karna`); if (n) act(`/admin/installments/${i.id}/waive`, { note: n }, 'Waive kar diya.');
                            }}>Waive</button>
                          </>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}

            {tab === 'payments' && (
              <table className="w-full">
                <thead className="text-left text-slate-500"><tr><th className="py-1">Date</th><th>Method</th><th className="text-right">Amount</th><th>Receipt</th><th>Ref / note</th><th></th></tr></thead>
                <tbody>
                  {plan.payments.length === 0 && <tr><td colSpan={6} className="py-3 text-slate-500">Abhi koi payment nahi.</td></tr>}
                  {plan.payments.map(p => (
                    <tr key={p.id} className={`border-t border-slate-100 dark:border-slate-800 ${p.status !== 'captured' ? 'opacity-50' : ''} text-slate-800 dark:text-slate-200`}>
                      <td className="py-2">{p.receivedOn || '—'}</td>
                      <td>{METHOD_LABEL[p.method] || p.method}{p.status !== 'captured' ? ` (${p.status})` : ''}</td>
                      <td className="text-right font-bold">{rupees(p.amount)}</td>
                      <td>{p.receiptNo ? <button type="button" className="inline-flex items-center gap-1 text-blue-700 underline" onClick={() => openReceipt(p.id)}><ReceiptIcon className="w-3 h-3" />{p.receiptNo}</button> : '—'}</td>
                      <td className="text-[10px] text-slate-500">{p.referenceNo || p.razorpayPaymentId || ''}{p.note ? ` · ${p.note}` : ''}{p.voidReason ? ` · void: ${p.voidReason}` : ''}</td>
                      <td className="text-right">
                        {p.status === 'captured' && p.method !== 'razorpay' && (
                          <button type="button" className="text-red-700 underline" onClick={() => {
                            const n = askNote(`${rupees(p.amount)} (${p.receiptNo}) wali entry void karna`); if (n && window.confirm('Entry void karein? Amount baki mein wapas jud jayega.')) act(`/admin/payments/${p.id}/void`, { reason: n }, 'Entry void ho gayi.');
                          }}>Void</button>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}

            {tab === 'reminders' && (
              <table className="w-full">
                <thead className="text-left text-slate-500"><tr><th className="py-1">When</th><th>Kist</th><th>Type</th><th>Channel</th><th>Status</th></tr></thead>
                <tbody>
                  {plan.reminders.length === 0 && <tr><td colSpan={5} className="py-3 text-slate-500">Abhi koi reminder nahi gaya.</td></tr>}
                  {plan.reminders.map((r, i) => (
                    <tr key={i} className="border-t border-slate-100 dark:border-slate-800 text-slate-800 dark:text-slate-200">
                      <td className="py-1.5">{new Date(r.sent_at).toLocaleString('en-IN')}</td><td>#{r.seq_no}</td><td>{r.reminder_type}</td><td>{r.channel}</td>
                      <td title={r.error || ''}>{r.status}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}

            {tab === 'audit' && (
              <div className="space-y-1.5">
                {plan.audit.length === 0 && <p className="text-slate-500">Koi admin action nahi.</p>}
                {plan.audit.map((a, i) => (
                  <div key={i} className="p-2 rounded-xl border border-slate-200 dark:border-slate-800">
                    <p className="font-bold text-slate-900 dark:text-white">{a.action} <span className="font-normal text-slate-500">· {a.admin_name || 'admin'} · {new Date(a.created_at).toLocaleString('en-IN')}</span></p>
                    <p className="text-[10px] text-slate-500 break-all">{a.old_value ? `old: ${a.old_value} → ` : ''}{a.new_value ? `new: ${a.new_value}` : ''}</p>
                  </div>
                ))}
                {plan.suspensions.map((s, i) => (
                  <p key={`s${i}`} className="text-[11px] text-slate-600 dark:text-slate-400">Suspension ({s.reason}) {new Date(s.suspended_at).toLocaleString('en-IN')}{s.restored_at ? ` → restored ${new Date(s.restored_at).toLocaleString('en-IN')} (${s.restore_reason})` : ' — abhi bhi chalu'}</p>
                ))}
              </div>
            )}
          </>
        )}
        {receipt && <ReceiptModal receipt={receipt} onClose={() => setReceipt(null)} />}
      </div>
    </div>
  );
}

// ── Offline enrolment ───────────────────────────────────────────────────────

function EnrolModal({ items, onClose, onDone }: { items: Item[]; onClose: () => void; onDone: (planId: string) => void }) {
  const offered = useMemo(() => items.filter(i => i.pricePaise >= 200), [items]);
  const [mode, setMode] = useState<'new' | 'existing'>('new');
  const [form, setForm] = useState({ fullName: '', email: '', mobile: '', itemId: '', count: '', startDate: today(), consentMethod: 'paper_signed', sendWelcomeEmail: true });
  const [search, setSearch] = useState('');
  const [found, setFound] = useState<{ id: string; fullName: string; email: string; mobile: string | null }[]>([]);
  const [picked, setPicked] = useState<{ id: string; fullName: string; email: string } | null>(null);
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    const t = setTimeout(async () => {
      if (mode !== 'existing' || search.trim().length < 2) { setFound([]); return; }
      const r = await api<typeof found>(`/admin/students?q=${encodeURIComponent(search.trim())}`);
      if (r.success && r.data) setFound(r.data);
    }, 300);
    return () => clearTimeout(t);
  }, [search, mode]);

  const item = offered.find(i => i.id === form.itemId);
  const submit = async () => {
    setErr('');
    if (!form.itemId) { setErr('Course / test series chunein.'); return; }
    if (mode === 'new' && (!form.fullName.trim() || !/^\S+@\S+\.\S+$/.test(form.email))) { setErr('Naam aur sahi email zaroori hai.'); return; }
    if (mode === 'existing' && !picked) { setErr('Student chunein.'); return; }
    const count = Number(form.count || item?.installmentMonths || 0);
    if (!Number.isInteger(count) || count < 2 || count > 36) { setErr('Kist ki ginti 2 se 36 ke beech daaliye.'); return; }
    setBusy(true);
    const r = await api<{ planId: string; accountCreated: boolean }>('/admin/enrol', {
      method: 'POST',
      body: mode === 'new'
        ? { fullName: form.fullName, email: form.email, mobile: form.mobile || undefined, itemId: form.itemId, installmentCount: count, startDate: form.startDate, consentMethod: form.consentMethod, sendWelcomeEmail: form.sendWelcomeEmail }
        : { userId: picked!.id, itemId: form.itemId, installmentCount: count, startDate: form.startDate, consentMethod: form.consentMethod },
    });
    setBusy(false);
    if (r.success && r.data) onDone(r.data.planId);
    else setErr(r.error || 'Enrol nahi ho paya.');
  };

  return (
    <div className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4" onClick={onClose}>
      <div className="w-full max-w-lg bg-white dark:bg-slate-950 rounded-2xl p-5 space-y-3 text-xs" onClick={e => e.stopPropagation()}>
        <div className="flex justify-between items-center">
          <p className="text-base font-black text-slate-900 dark:text-white">Offline student: installment plan</p>
          <button type="button" onClick={onClose}><X className="w-5 h-5" /></button>
        </div>
        <div className="flex gap-2">
          {(['new', 'existing'] as const).map(m => (
            <button key={m} type="button" onClick={() => setMode(m)} className={`${BTN} ${mode === m ? 'bg-blue-800 text-white' : 'bg-slate-100 dark:bg-slate-800'}`}>{m === 'new' ? 'Naya student' : 'Pehle se registered'}</button>
          ))}
        </div>
        {mode === 'new' ? (
          <div className="grid gap-2">
            <input className={INPUT} placeholder="Poora naam *" value={form.fullName} onChange={e => setForm(f => ({ ...f, fullName: e.target.value }))} />
            <input className={INPUT} type="email" placeholder="Email *" value={form.email} onChange={e => setForm(f => ({ ...f, email: e.target.value }))} />
            <input className={INPUT} placeholder="Mobile" value={form.mobile} onChange={e => setForm(f => ({ ...f, mobile: e.target.value }))} />
            <label className="flex items-center gap-2 text-slate-700 dark:text-slate-300"><input type="checkbox" checked={form.sendWelcomeEmail} onChange={e => setForm(f => ({ ...f, sendWelcomeEmail: e.target.checked }))} /> Welcome email bhejo (password set karne ka tarika)</label>
          </div>
        ) : (
          <div className="space-y-2">
            <input className={INPUT} placeholder="Naam, email, mobile ya roll no. se search" value={search} onChange={e => { setSearch(e.target.value); setPicked(null); }} />
            {picked ? <p className="font-bold text-emerald-700">Chuna: {picked.fullName} ({picked.email})</p> : found.map(u => (
              <button key={u.id} type="button" onClick={() => setPicked(u)} className="block w-full text-left p-2 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800">{u.fullName} · {u.email} · {u.mobile || ''}</button>
            ))}
          </div>
        )}
        <div className="grid grid-cols-[1fr_7rem] gap-2">
          <select className={INPUT} value={form.itemId} onChange={e => setForm(f => ({ ...f, itemId: e.target.value, count: '' }))}>
            <option value="">Course / test series chunein *</option>
            {offered.map(i => <option key={i.id} value={i.id}>{i.type === 'test_series' ? '[TS] ' : ''}{i.title} — {rupees(i.pricePaise)}{i.installmentMonths ? ` / default ${i.installmentMonths} kist` : ''}</option>)}
          </select>
          <input className={INPUT} type="number" min={2} max={36} placeholder="Kitni kist *"
            value={form.count || (item?.installmentMonths ? String(item.installmentMonths) : '')}
            onChange={e => setForm(f => ({ ...f, count: e.target.value }))} />
        </div>
        {item && (() => {
          const n = Number(form.count || item.installmentMonths || 0);
          if (!n || n < 2) return <p className="text-amber-700">Is student ke liye kist ki ginti daaliye (2–36).</p>;
          return <p className="text-slate-600 dark:text-slate-300">{n} kist: har kist lagbhag {rupees(Math.floor(item.pricePaise / 100 / n) * 100)}, aakhri mein bacha hua. Koi extra fee nahi. Ye ginti sirf is student ke liye hai; course ka default nahi badlega.</p>;
        })()}
        <div className="grid grid-cols-2 gap-2">
          <label className="space-y-1"><span className="text-slate-500">Pehli kist ki date</span><input className={INPUT} type="date" value={form.startDate} onChange={e => setForm(f => ({ ...f, startDate: e.target.value }))} /></label>
          <label className="space-y-1"><span className="text-slate-500">Policy consent</span>
            <select className={INPUT} value={form.consentMethod} onChange={e => setForm(f => ({ ...f, consentMethod: e.target.value }))}>
              <option value="paper_signed">Form par sign liya</option><option value="admin_recorded">Zubani bataya (admin ne record kiya)</option>
            </select>
          </label>
        </div>
        {err && <p className="text-red-600 font-semibold">{err}</p>}
        <button type="button" disabled={busy} onClick={submit} className={`${BTN} w-full bg-emerald-600 text-white py-3`}>{busy ? 'Saving…' : 'Plan banao'}</button>
        <p className="text-[10px] text-slate-500">Plan banne ke baad drawer khulega: wahan pehli payment (cash/UPI/…) add karein. Pehli kist poori hote hi access chalu.</p>
      </div>
    </div>
  );
}

// ── Collections report ──────────────────────────────────────────────────────

interface PaymentReportRow {
  id: string; received_on: string | null; receipt_no: string | null; fullName: string; mobile: string | null; email: string;
  item_title: string; method: string; amount: number; status: string; collected_by_name: string | null;
  reference_no: string | null; razorpay_payment_id: string | null;
}

function CollectionsView() {
  const [range, setRange] = useState({ from: today(), to: today(), method: '' });
  const [data, setData] = useState<{ totals: Record<string, number>; grandTotal: number; rows: PaymentReportRow[] } | null>(null);
  const load = useCallback(async () => {
    const p = new URLSearchParams({ from: range.from, to: range.to, ...(range.method ? { method: range.method } : {}) });
    const r = await api<typeof data>(`/admin/payments?${p}`);
    if (r.success && r.data) setData(r.data);
  }, [range]);
  useEffect(() => { const t = setTimeout(load, 0); return () => clearTimeout(t); }, [load]);

  const downloadCsv = async () => {
    const p = new URLSearchParams({ from: range.from, to: range.to, format: 'csv', ...(range.method ? { method: range.method } : {}) });
    const res = await fetch(`${API}/admin/payments?${p}`, { headers: adminHeaders() });
    warnIfRefused(res.status);
    if (!res.ok) return;
    const url = URL.createObjectURL(await res.blob());
    const a = document.createElement('a'); a.href = url; a.download = `installment-payments-${range.from}-to-${range.to}.csv`; a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="space-y-3 text-xs">
      <div className="flex flex-wrap gap-2 items-end">
        <label className="space-y-1"><span className="text-slate-500">From</span><input className={INPUT} type="date" value={range.from} onChange={e => setRange(r => ({ ...r, from: e.target.value }))} /></label>
        <label className="space-y-1"><span className="text-slate-500">To</span><input className={INPUT} type="date" value={range.to} onChange={e => setRange(r => ({ ...r, to: e.target.value }))} /></label>
        <select className={`${INPUT} w-auto`} value={range.method} onChange={e => setRange(r => ({ ...r, method: e.target.value }))}>
          <option value="">All methods</option><option value="razorpay">Razorpay</option>{METHODS.map(m => <option key={m.id} value={m.id}>{m.label}</option>)}
        </select>
        <button type="button" onClick={downloadCsv} className={`${BTN} bg-slate-900 text-white`}><Download className="w-4 h-4" /> CSV</button>
      </div>
      {data && (
        <>
          <div className="flex flex-wrap gap-2">
            <div className="p-3 rounded-2xl bg-emerald-50 border border-emerald-200"><p className="text-[10px] uppercase font-bold text-emerald-700">Total</p><p className="text-lg font-black text-emerald-900">{rupees(data.grandTotal)}</p></div>
            {Object.entries(data.totals).map(([m, v]) => (
              <div key={m} className="p-3 rounded-2xl bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-800"><p className="text-[10px] uppercase font-bold text-slate-500">{METHOD_LABEL[m] || m}</p><p className="text-lg font-black text-slate-900 dark:text-white">{rupees(v)}</p></div>
            ))}
          </div>
          <div className="overflow-x-auto rounded-2xl border border-slate-200 dark:border-slate-700">
            <table className="w-full">
              <thead className="bg-slate-50 dark:bg-slate-800 text-left text-slate-500"><tr><th className="p-2">Date</th><th>Receipt</th><th>Student</th><th>Program</th><th>Method</th><th className="text-right">Amount</th><th>Collected by</th><th>Ref</th></tr></thead>
              <tbody>
                {data.rows.length === 0 && <tr><td colSpan={8} className="p-4 text-center text-slate-500">Is date range mein koi payment nahi.</td></tr>}
                {data.rows.map(r => (
                  <tr key={r.id} className={`border-t border-slate-100 dark:border-slate-800 text-slate-800 dark:text-slate-200 ${r.status === 'voided' ? 'line-through opacity-50' : ''}`}>
                    <td className="p-2">{r.received_on}</td><td>{r.receipt_no}</td><td>{r.fullName}<p className="text-[10px] text-slate-500">{r.mobile || r.email}</p></td>
                    <td>{r.item_title}</td><td>{METHOD_LABEL[r.method] || r.method}</td><td className="text-right font-bold">{rupees(r.amount)}</td>
                    <td>{r.collected_by_name || (r.method === 'razorpay' ? 'Online' : '—')}</td><td className="text-[10px]">{r.reference_no || r.razorpay_payment_id || ''}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </>
      )}
    </div>
  );
}

// ── Course settings: installment months per course / test series ────────────

function SettingsView({ items, reload }: { items: Item[]; reload: () => void }) {
  const [edit, setEdit] = useState<Record<string, string>>({});
  const [q, setQ] = useState('');
  const save = async (item: Item) => {
    const raw = edit[item.id];
    const months = raw === '' || raw === undefined ? null : Number(raw);
    const r = await api(`/admin/items/${encodeURIComponent(item.id)}/months`, { method: 'PUT', body: { months } });
    if (r.success) { setEdit(e => { const n = { ...e }; delete n[item.id]; return n; }); reload(); }
    else notify(r.error || 'Save nahi hua.');
  };
  const list = items.filter(i => i.title.toLowerCase().includes(q.toLowerCase()));
  return (
    <div className="space-y-3 text-xs">
      <p className="text-slate-600 dark:text-slate-300 flex items-center gap-1.5"><Settings2 className="w-4 h-4" /> Har course / test series mein kitni monthly kist ho sakti hain. Khali ya 1 = installment option band. Price wahi rahega, koi extra fee nahi.</p>
      <input className={INPUT} placeholder="Search" value={q} onChange={e => setQ(e.target.value)} />
      <div className="overflow-x-auto rounded-2xl border border-slate-200 dark:border-slate-700">
        <table className="w-full">
          <thead className="bg-slate-50 dark:bg-slate-800 text-left text-slate-500"><tr><th className="p-2">Program</th><th>Price</th><th>Duration (text)</th><th>Installments</th><th></th></tr></thead>
          <tbody>
            {list.map(i => {
              const value = edit[i.id] ?? (i.installmentMonths ? String(i.installmentMonths) : '');
              const dirty = edit[i.id] !== undefined;
              return (
                <tr key={i.id} className="border-t border-slate-100 dark:border-slate-800 text-slate-800 dark:text-slate-200">
                  <td className="p-2">{i.type === 'test_series' ? <span className="text-[10px] font-bold text-amber-700 mr-1">TS</span> : null}{i.title}</td>
                  <td>{rupees(i.pricePaise)}</td>
                  <td className="text-slate-500">{i.duration || '—'}{i.suggestedMonths && !i.installmentMonths ? <span className="ml-1 text-blue-700">(suggest {i.suggestedMonths})</span> : null}</td>
                  <td><input className={`${INPUT} w-20`} type="number" min={0} max={36} value={value} onChange={e => setEdit(s => ({ ...s, [i.id]: e.target.value }))} placeholder="off" /></td>
                  <td>{dirty && <button type="button" onClick={() => save(i)} className={`${BTN} bg-blue-800 text-white`}>Save</button>}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </div>
  );
}
