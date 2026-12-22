'use client';

/* eslint-disable @next/next/no-img-element */
import { useEffect, useState } from 'react';
import { useParams } from 'next/navigation';
import Link from 'next/link';
import { ShieldCheck, AlertTriangle, RefreshCw } from 'lucide-react';

const getBackendUrl = () => {
  if (process.env.NEXT_PUBLIC_BACKEND_URL) return process.env.NEXT_PUBLIC_BACKEND_URL;
  if (typeof window !== 'undefined') return `http://${window.location.hostname || 'localhost'}:5000`;
  return 'http://127.0.0.1:5000';
};

interface VerifyResult {
  rollNumber: string;
  name: string;
  photoUrl: string | null;
  status: 'ACTIVE' | 'EXPIRED';
  validTill: string | null;
  programs: { title: string; validTill: string | null; active: boolean }[];
}

const fmt = (iso: string | null) =>
  iso ? new Date(iso).toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric', timeZone: 'Asia/Kolkata' }) : 'Program duration';

/** Public page the ID card QR opens: shows who the card belongs to and whether it is valid today. */
export default function VerifyIdPage() {
  // The QR carries a secret card token, not the roll number, so roll numbers can't be guessed to look students up
  const params = useParams<{ token: string }>();
  const token = decodeURIComponent(String(params?.token || ''));
  const [data, setData] = useState<VerifyResult | null>(null);
  const [notFound, setNotFound] = useState(false);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    if (!token) return;
    let cancelled = false;
    fetch(`${getBackendUrl()}/api/id-card/verify/${encodeURIComponent(token)}`)
      .then(r => r.json())
      .then(json => {
        if (cancelled) return;
        if (json?.success) setData(json.data);
        else setNotFound(true);
      })
      .catch(() => !cancelled && setNotFound(true))
      .finally(() => !cancelled && setLoading(false));
    return () => { cancelled = true; };
  }, [token]);

  const resolvePhoto = (url: string | null) => {
    if (!url) return null;
    return /^https?:\/\//i.test(url) ? url : `${getBackendUrl()}/${url.replace(/^\/+/, '')}`;
  };

  return (
    <div className="min-h-[70vh] bg-[var(--bg-color)] py-12 px-4">
      <div className="max-w-md mx-auto rounded-3xl border border-[var(--card-border)] bg-[var(--card-bg)] shadow-xl overflow-hidden">
        <div className="bg-[#0C1220] px-6 py-5 flex items-center justify-between">
          <img src="/lightlogofull.png" alt="Final Attempt" className="h-8 w-auto" />
          <span className="text-[10px] font-black uppercase tracking-widest text-[#F28C00]">ID Verification</span>
        </div>

        <div className="p-6">
          {loading ? (
            <div className="py-10 flex items-center justify-center gap-2 text-sm text-slate-500">
              <RefreshCw className="w-4 h-4 animate-spin" /> Checking ID card...
            </div>
          ) : notFound || !data ? (
            <div className="py-8 text-center space-y-3">
              <AlertTriangle className="w-12 h-12 text-rose-500 mx-auto" />
              <h1 className="font-black text-lg text-[var(--text-color)]">ID card not found</h1>
              <p className="text-sm text-slate-500">
                Ye QR kisi valid Final Attempt ID card ka nahi hai. Card owner se naya QR mangiye.
              </p>
            </div>
          ) : (
            <div className="space-y-5">
              <div
                className={`flex items-center gap-2 px-4 py-3 rounded-2xl font-black text-sm ${
                  data.status === 'ACTIVE'
                    ? 'bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 border border-emerald-500/30'
                    : 'bg-rose-500/10 text-rose-600 dark:text-rose-400 border border-rose-500/30'
                }`}
              >
                {data.status === 'ACTIVE' ? <ShieldCheck className="w-5 h-5" /> : <AlertTriangle className="w-5 h-5" />}
                {data.status === 'ACTIVE' ? 'Verified — Active Final Attempt student' : 'Card expired — no active program'}
              </div>

              <div className="flex items-center gap-4">
                {resolvePhoto(data.photoUrl) ? (
                  <img src={resolvePhoto(data.photoUrl)!} alt={data.name} className="w-20 h-20 rounded-full object-cover border-4 border-[#F28C00]" />
                ) : (
                  <div className="w-20 h-20 rounded-full bg-slate-800 border-4 border-[#F28C00] flex items-center justify-center text-white font-black text-2xl">
                    {data.name.split(/\s+/).slice(0, 2).map(w => w[0]?.toUpperCase()).join('')}
                  </div>
                )}
                <div>
                  <p className="text-[10px] font-black uppercase tracking-widest text-slate-500">Student</p>
                  <h1 className="font-black text-xl text-[var(--text-color)] uppercase">{data.name}</h1>
                  <p className="text-sm font-black text-[#F28C00]">{data.rollNumber}</p>
                </div>
              </div>

              <div className="space-y-2">
                <p className="text-[10px] font-black uppercase tracking-widest text-slate-500">Programs</p>
                {data.programs.map((p, i) => (
                  <div key={i} className="flex items-start justify-between gap-3 p-3 rounded-xl border border-[var(--card-border)]">
                    <span className="text-sm font-bold text-[var(--text-color)]">{p.title}</span>
                    <span className={`shrink-0 text-[11px] font-black ${p.active ? 'text-emerald-600' : 'text-rose-500'}`}>
                      {p.active ? `Valid till ${fmt(p.validTill)}` : 'Expired'}
                    </span>
                  </div>
                ))}
              </div>
            </div>
          )}

          <div className="pt-6 text-center">
            <Link href="/" className="text-xs font-bold text-[#F28C00] hover:underline">finalattemptias.com</Link>
          </div>
        </div>
      </div>
    </div>
  );
}
