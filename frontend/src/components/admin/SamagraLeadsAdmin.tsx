'use client';

// PYQ Samagra leads: students who started PYQ Samagra with their name and mobile number (no OTP).
// Newest first, searchable, with a CSV download and a WhatsApp link for each.
import { useEffect, useState } from 'react';
import { Download, Loader2, MessageCircle, RefreshCw, Search } from 'lucide-react';
import { adminHeaders, warnIfRefused } from '@/utils/adminAuth';
import { notify } from '@/utils/notify';

const BACKEND_URL = process.env.NEXT_PUBLIC_BACKEND_URL || 'http://localhost:5000';
const API = `${BACKEND_URL}/api/practice/admin/samagra-leads`;

interface Lead { id: string; name: string; mobile: string; userId: string | null; visits: number; answered: number; createdAt: string; lastSeenAt: string }
interface Page { total: number; page: number; pageSize: number; items: Lead[] }

const when = (iso: string) => new Date(iso).toLocaleString('en-IN', { day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' });

export default function SamagraLeadsAdmin() {
  const [search, setSearch] = useState('');
  const [query, setQuery] = useState('');
  const [page, setPage] = useState(1);
  const [data, setData] = useState<{ key: string; page: Page | null; error: string }>({ key: '', page: null, error: '' });
  const [reload, setReload] = useState(0);
  const [downloading, setDownloading] = useState(false);

  useEffect(() => {
    const id = setTimeout(() => { setQuery(search.trim()); setPage(1); }, 400);
    return () => clearTimeout(id);
  }, [search]);

  const key = `${query}|${page}|${reload}`;
  useEffect(() => {
    let off = false;
    fetch(`${API}?search=${encodeURIComponent(query)}&page=${page}`, { headers: adminHeaders() })
      .then(async res => {
        warnIfRefused(res.status);
        const body = await res.json().catch(() => ({}));
        if (off) return;
        if (!res.ok || !body.success) setData({ key, page: null, error: body.error || `Request failed (${res.status}).` });
        else setData({ key, page: body.data, error: '' });
      })
      .catch(() => { if (!off) setData({ key, page: null, error: 'Could not reach the server.' }); });
    return () => { off = true; };
  }, [key, query, page]);

  const download = async () => {
    setDownloading(true);
    try {
      const res = await fetch(`${API}?format=csv&search=${encodeURIComponent(query)}`, { headers: adminHeaders() });
      warnIfRefused(res.status);
      if (!res.ok) throw new Error(`Request failed (${res.status}).`);
      const url = URL.createObjectURL(await res.blob());
      const a = document.createElement('a');
      a.href = url;
      a.download = `pyq-samagra-leads-${new Date().toISOString().slice(0, 10)}.csv`;
      a.click();
      setTimeout(() => URL.revokeObjectURL(url), 10_000);
    } catch (e) { notify((e as Error).message); }
    finally { setDownloading(false); }
  };

  const p = data.page;
  const loading = data.key !== key;
  const pages = p ? Math.max(1, Math.ceil(p.total / p.pageSize)) : 1;

  return (
    <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-white/10 p-5 rounded-3xl shadow-xs space-y-4">
      <div className="flex flex-col sm:flex-row justify-between sm:items-center gap-3">
        <div>
          <h3 className="font-extrabold text-sm text-slate-900 dark:text-white">PYQ Samagra leads {p ? <span className="text-slate-500 font-semibold">({p.total})</span> : null}</h3>
          <p className="text-[11px] text-slate-500 dark:text-slate-400 font-medium">Students who started PYQ Samagra with their name and mobile number. The number is not verified by OTP.</p>
        </div>
        <div className="flex items-center gap-2">
          <label className="relative">
            <Search className="w-3.5 h-3.5 absolute left-2.5 top-1/2 -translate-y-1/2 text-slate-400" />
            <input value={search} onChange={e => setSearch(e.target.value)} placeholder="Name or number" aria-label="Search leads"
              className="pl-8 pr-3 py-2 rounded-xl border border-slate-200 dark:border-white/10 bg-white dark:bg-slate-800 text-xs w-44" />
          </label>
          <button type="button" onClick={() => setReload(r => r + 1)} className="p-2 rounded-xl border border-slate-200 dark:border-white/10" aria-label="Refresh">
            <RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin' : ''}`} />
          </button>
          <button type="button" onClick={download} disabled={downloading || !p?.total}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-blue-700 text-white text-xs font-bold disabled:opacity-50">
            {downloading ? <Loader2 className="w-4 h-4 animate-spin" /> : <Download className="w-4 h-4" />} CSV
          </button>
        </div>
      </div>

      {data.error && <p className="text-xs text-red-600">{data.error}</p>}
      {p && (
        <div className="overflow-x-auto">
          <table className="w-full text-xs">
            <thead>
              <tr className="text-left text-slate-500 border-b border-slate-200 dark:border-white/10">
                <th className="py-2 pr-3">Name</th><th className="py-2 pr-3">Mobile</th><th className="py-2 pr-3 text-right">Answered</th>
                <th className="py-2 pr-3 text-right">Visits</th><th className="py-2 pr-3">Logged in later</th><th className="py-2 pr-3">First visit</th><th className="py-2 pr-3">Last visit</th><th />
              </tr>
            </thead>
            <tbody>
              {p.items.map(l => (
                <tr key={l.id} className="border-b border-slate-100 dark:border-white/5">
                  <td className="py-2 pr-3 font-semibold text-slate-900 dark:text-white">{l.name}</td>
                  <td className="py-2 pr-3 tabular-nums"><a href={`tel:+91${l.mobile}`} className="hover:underline">{l.mobile}</a></td>
                  <td className="py-2 pr-3 text-right tabular-nums">{l.answered}</td>
                  <td className="py-2 pr-3 text-right tabular-nums">{l.visits}</td>
                  <td className="py-2 pr-3">{l.userId ? 'Yes' : 'No'}</td>
                  <td className="py-2 pr-3 whitespace-nowrap">{when(l.createdAt)}</td>
                  <td className="py-2 pr-3 whitespace-nowrap">{when(l.lastSeenAt)}</td>
                  <td className="py-2">
                    <a href={`https://wa.me/91${l.mobile}`} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1 text-emerald-700 font-bold" aria-label={`WhatsApp ${l.name}`}>
                      <MessageCircle className="w-3.5 h-3.5" /> WhatsApp
                    </a>
                  </td>
                </tr>
              ))}
              {!p.items.length && <tr><td colSpan={8} className="py-6 text-center text-slate-500">No leads yet.</td></tr>}
            </tbody>
          </table>
        </div>
      )}
      {p && pages > 1 && (
        <div className="flex items-center justify-end gap-2 text-xs">
          <button type="button" disabled={page <= 1} onClick={() => setPage(page - 1)} className="px-3 py-1.5 rounded-lg border border-slate-200 dark:border-white/10 disabled:opacity-40">Previous</button>
          <span>Page {page} of {pages}</span>
          <button type="button" disabled={page >= pages} onClick={() => setPage(page + 1)} className="px-3 py-1.5 rounded-lg border border-slate-200 dark:border-white/10 disabled:opacity-40">Next</button>
        </div>
      )}
    </div>
  );
}
