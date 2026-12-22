'use client';

/* eslint-disable @next/next/no-img-element */
import { useEffect, useState } from 'react';
import { Download, Share2, BadgeCheck, RefreshCw } from 'lucide-react';
import { useTheme } from '@/context/ThemeContext';

const getBackendUrl = () => {
  if (process.env.NEXT_PUBLIC_BACKEND_URL) return process.env.NEXT_PUBLIC_BACKEND_URL;
  if (typeof window !== 'undefined') return `http://${window.location.hostname || 'localhost'}:5000`;
  return 'http://127.0.0.1:5000';
};

interface CardInfo {
  eligible: boolean;
  rollNumber: string | null;
  status: 'ACTIVE' | 'EXPIRED' | 'NONE';
  verifyUrl: string | null;
}

/** Digital student ID card: shown once the student has a paid program. */
export default function StudentIdCard({ accessToken, compact = false }: { accessToken: string | null; compact?: boolean }) {
  // The card follows the website theme: light card in light mode, dark card in dark mode
  const { theme } = useTheme();
  const [info, setInfo] = useState<CardInfo | null>(null);
  const [cards, setCards] = useState<Partial<Record<'light' | 'dark', { blob: Blob; url: string }>>>({});
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!accessToken) return;
    let cancelled = false;
    const made: string[] = [];
    const headers = { Authorization: `Bearer ${accessToken}` };
    (async () => {
      try {
        const res = await fetch(`${getBackendUrl()}/api/id-card/me`, { headers, credentials: 'include' });
        const json = await res.json();
        if (cancelled) return;
        if (!json?.success) throw new Error(json?.error || 'Could not load ID card.');
        setInfo(json.data);
        if (!json.data?.eligible) return;
        // Load both versions once, so switching the theme swaps the card instantly
        const load = async (t: 'light' | 'dark') => {
          const r = await fetch(`${getBackendUrl()}/api/id-card/me.png?theme=${t}`, { headers, credentials: 'include' });
          if (!r.ok) throw new Error('Could not create the ID card.');
          const b = await r.blob();
          if (cancelled) return;
          const url = URL.createObjectURL(b);
          made.push(url);
          setCards(prev => ({ ...prev, [t]: { blob: b, url } }));
        };
        const first = document.documentElement.classList.contains('dark') ? 'dark' : 'light';
        await load(first);
        if (!cancelled) setLoading(false);
        await load(first === 'dark' ? 'light' : 'dark');
      } catch (err) {
        if (!cancelled) setError((err as Error).message);
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();
    return () => {
      cancelled = true;
      made.forEach(u => URL.revokeObjectURL(u));
    };
  }, [accessToken]);

  const current = cards[theme === 'dark' ? 'dark' : 'light'] || cards.dark || cards.light;
  const imgUrl = current?.url || null;
  const blob = current?.blob || null;

  // No paid program yet → no card
  if (!accessToken || (!loading && info && !info.eligible)) return null;

  const fileName = `FinalAttempt-ID-${info?.rollNumber || 'card'}-${theme === 'dark' ? 'dark' : 'light'}.png`;

  const handleDownload = () => {
    if (!imgUrl) return;
    const a = document.createElement('a');
    a.href = imgUrl;
    a.download = fileName;
    a.click();
  };

  const handleShare = async () => {
    if (!blob) return;
    const file = new File([blob], fileName, { type: 'image/png' });
    const nav = navigator as Navigator & { canShare?: (d: ShareData) => boolean };
    try {
      if (nav.share && nav.canShare?.({ files: [file] })) {
        await nav.share({ files: [file], title: 'My Final Attempt ID Card', text: info?.verifyUrl || '' });
      } else if (nav.share && info?.verifyUrl) {
        await nav.share({ title: 'My Final Attempt ID Card', url: info.verifyUrl });
      } else {
        handleDownload();
      }
    } catch {
      /* user closed the share sheet */
    }
  };

  return (
    <div className="rounded-3xl border border-gray-200 dark:border-white/10 bg-white dark:bg-[#0d1424] p-4 sm:p-5">
      {/* Vertical card on the left, details and actions beside it (stacked on phones) */}
      <div className={compact ? 'flex flex-col gap-4' : 'flex flex-col sm:flex-row gap-5 sm:items-center'}>
        <div className={compact ? 'w-full max-w-[220px] mx-auto shrink-0' : 'w-full max-w-[260px] mx-auto sm:mx-0 shrink-0'}>
          {loading ? (
            <div className="aspect-[1276/2024] w-full rounded-2xl bg-gray-100 dark:bg-white/5 flex items-center justify-center text-xs text-gray-500 gap-2">
              <RefreshCw className="w-4 h-4 animate-spin" /> Creating...
            </div>
          ) : error ? (
            <p className="text-xs text-rose-600">{error}</p>
          ) : imgUrl ? (
            <img src={imgUrl} alt={`Student ID card ${info?.rollNumber || ''}`} className="w-full rounded-2xl shadow-lg" />
          ) : null}
        </div>

        <div className="flex-1 min-w-0 space-y-4">
          <div className="flex flex-wrap items-center gap-2">
            <BadgeCheck className="w-5 h-5 text-amber-500" />
            <h3 className="font-extrabold text-base sm:text-lg text-gray-950 dark:text-white">My Student ID Card</h3>
            {info?.status === 'ACTIVE' && (
              <span className="px-2 py-0.5 rounded-md bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 text-[10px] font-black uppercase">Active</span>
            )}
            {info?.status === 'EXPIRED' && (
              <span className="px-2 py-0.5 rounded-md bg-rose-500/10 text-rose-600 dark:text-rose-400 text-[10px] font-black uppercase">Expired</span>
            )}
          </div>

          {info?.rollNumber && (
            <div>
              <p className="text-[10px] font-black uppercase tracking-widest text-gray-500 dark:text-gray-400">Roll No.</p>
              <p className="text-2xl font-black text-amber-600 dark:text-amber-500">{info.rollNumber}</p>
            </div>
          )}

          <p className={`text-xs text-gray-600 dark:text-gray-400 leading-relaxed ${compact ? 'hidden' : ''}`}>
            Ye aapka digital ID card hai. Website ka theme badalne par card bhi light ya dark ho jaata hai.
            Card ka QR scan karke koi bhi check kar sakta hai ki aap Final Attempt ke active student hain.
          </p>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={handleDownload}
              disabled={!imgUrl}
              className="flex items-center gap-1.5 px-4 py-2.5 rounded-xl bg-amber-500 hover:bg-amber-600 disabled:opacity-50 text-slate-950 text-xs font-black cursor-pointer"
            >
              <Download className="w-3.5 h-3.5" /> Download
            </button>
            <button
              type="button"
              onClick={handleShare}
              disabled={!imgUrl}
              className="flex items-center gap-1.5 px-4 py-2.5 rounded-xl border border-gray-300 dark:border-white/15 text-gray-800 dark:text-gray-100 hover:border-amber-500 disabled:opacity-50 text-xs font-bold cursor-pointer"
            >
              <Share2 className="w-3.5 h-3.5" /> Share
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
