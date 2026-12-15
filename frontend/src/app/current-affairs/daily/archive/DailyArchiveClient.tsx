'use client';

import { useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { Calendar, ChevronRight } from 'lucide-react';
import { db, DynamicCurrentAffairEdition } from '@/services/db';
import { useLocale } from '@/context/LocaleContext';

/** Local-time date from YYYY-MM-DD (new Date(string) would parse it as UTC). */
const toDate = (iso: string) => {
  const [y, m, d] = iso.split('-').map(Number);
  return new Date(y, m - 1, d || 1);
};

export default function DailyArchiveClient() {
  const { locale } = useLocale();
  const hi = locale === 'hi';
  const [editions, setEditions] = useState<DynamicCurrentAffairEdition[]>([]);
  const [loading, setLoading] = useState(true);
  const [picked, setPicked] = useState<string | null>(null); // YYYY-MM

  useEffect(() => {
    let active = true;
    db.getDynamicCurrentAffairsEditions(false)
      .then(list => { if (active) setEditions(list || []); })
      .catch(err => console.error('Error loading daily archive:', err))
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [locale]);

  /** YYYY-MM → that month's editions, newest first */
  const months = useMemo(() => {
    const map = new Map<string, DynamicCurrentAffairEdition[]>();
    editions
      .filter(e => /^\d{4}-\d{2}-\d{2}$/.test(e?.publishDate || ''))
      .sort((a, b) => b.publishDate.localeCompare(a.publishDate))
      .forEach(e => {
        const key = e.publishDate.slice(0, 7);
        map.set(key, [...(map.get(key) || []), e]);
      });
    return map;
  }, [editions]);

  const monthKeys = Array.from(months.keys());
  const activeMonth = picked && months.has(picked) ? picked : monthKeys[0];
  const years = Array.from(new Set(monthKeys.map(k => k.slice(0, 4))));
  const activeYear = activeMonth?.slice(0, 4);

  const fmt = (iso: string, opts: Intl.DateTimeFormatOptions) =>
    toDate(iso).toLocaleDateString(hi ? 'hi-IN' : 'en-GB', opts);

  return (
    <div className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 py-8 font-body space-y-6">
      <nav aria-label="Breadcrumb" className="flex flex-wrap items-center gap-2 text-xs font-semibold text-slate-500">
        <Link href="/" className="hover:text-amber-600">{hi ? 'होम' : 'Home'}</Link>
        <ChevronRight className="w-3.5 h-3.5" />
        <Link href="/current-affairs" className="hover:text-amber-600">{hi ? 'करंट अफेयर्स' : 'Current Affairs'}</Link>
        <ChevronRight className="w-3.5 h-3.5" />
        <span className="text-slate-900 dark:text-white">{hi ? 'दैनिक संग्रह' : 'Daily Archive'}</span>
      </nav>

      <header className="space-y-1">
        <h1 className="text-2xl font-heading font-bold text-slate-900 dark:text-white">
          {hi ? 'दैनिक करंट अफेयर्स संग्रह' : 'Daily Current Affairs Archive'}
        </h1>
        <p className="text-sm text-slate-600 dark:text-slate-400">
          {hi ? 'माह चुनें, फिर तिथि खोलें।' : 'Choose a month, then open a date.'}
        </p>
      </header>

      {loading ? (
        <p className="py-12 text-sm text-slate-500">{hi ? 'लोड हो रहा है…' : 'Loading…'}</p>
      ) : !activeMonth ? (
        <p className="py-12 text-sm text-slate-500">
          {hi ? 'अभी कोई दैनिक संस्करण प्रकाशित नहीं हुआ है।' : 'No daily editions have been published yet.'}
        </p>
      ) : (
        <>
          <div className="space-y-4 rounded-2xl border border-slate-200 dark:border-white/10 bg-white dark:bg-slate-900 p-4 sm:p-5">
            <div className="flex flex-wrap gap-2" role="group" aria-label={hi ? 'वर्ष' : 'Year'}>
              {years.map(y => (
                <button
                  key={y}
                  type="button"
                  aria-pressed={y === activeYear}
                  onClick={() => setPicked(monthKeys.find(k => k.startsWith(y)) || null)}
                  className={`px-4 py-1.5 rounded-lg text-sm font-bold cursor-pointer transition-colors ${
                    y === activeYear
                      ? 'bg-[#1E3A8A] text-white'
                      : 'bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 hover:bg-slate-200 dark:hover:bg-slate-700'
                  }`}
                >
                  {y}
                </button>
              ))}
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-2" role="group" aria-label={hi ? 'माह' : 'Month'}>
              {monthKeys.filter(k => k.startsWith(activeYear || '')).map(k => (
                <button
                  key={k}
                  type="button"
                  aria-pressed={k === activeMonth}
                  onClick={() => setPicked(k)}
                  className={`flex items-center justify-between gap-2 px-3.5 py-2.5 rounded-xl border text-sm font-semibold cursor-pointer transition-colors ${
                    k === activeMonth
                      ? 'border-amber-500 bg-amber-500/10 text-amber-800 dark:text-amber-300'
                      : 'border-slate-200 dark:border-white/10 text-slate-800 dark:text-slate-200 hover:border-amber-500/60'
                  }`}
                >
                  <span>{fmt(`${k}-01`, { month: 'long' })}</span>
                  <span className="text-xs font-medium opacity-75">{months.get(k)!.length}</span>
                </button>
              ))}
            </div>
          </div>

          <section aria-label={fmt(`${activeMonth}-01`, { month: 'long', year: 'numeric' })} className="space-y-3">
            <h2 className="text-lg font-heading font-bold text-slate-900 dark:text-white">
              {fmt(`${activeMonth}-01`, { month: 'long', year: 'numeric' })}
            </h2>
            <ul className="grid grid-cols-1 md:grid-cols-2 gap-3 items-start">
              {months.get(activeMonth)!.map(ed => {
                const articles = ed.articles || [];
                return (
                  <li key={ed.id || ed.publishDate} className="min-w-0 rounded-2xl border border-slate-200 dark:border-white/10 bg-white dark:bg-slate-900 p-4 space-y-2.5">
                    <Link
                      href={`/current-affairs/daily/${ed.publishDate}`}
                      className="flex items-center justify-between gap-2 text-sm font-bold text-[#1E3A8A] dark:text-amber-400 hover:underline"
                    >
                      <span className="flex items-center gap-2">
                        <Calendar className="w-4 h-4 text-amber-500 shrink-0" />
                        {fmt(ed.publishDate, { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric' })}
                      </span>
                      <ChevronRight className="w-4 h-4 shrink-0" />
                    </Link>
                    {articles.length > 0 && (
                      <ol className="space-y-1.5 list-decimal pl-5 text-xs text-slate-700 dark:text-slate-300">
                        {articles.map(a => (
                          <li key={a.id || a.slug}>
                            <Link
                              href={`/current-affairs/daily/${ed.publishDate}/${(a.category || 'general').toLowerCase().replace(/\s+/g, '-')}/${a.slug}`}
                              className="hover:text-amber-700 dark:hover:text-amber-400 hover:underline break-words"
                            >
                              {hi ? (a.title_hi || a.title) : (a.title_en || a.title)}
                            </Link>
                          </li>
                        ))}
                      </ol>
                    )}
                  </li>
                );
              })}
            </ul>
          </section>
        </>
      )}
    </div>
  );
}
