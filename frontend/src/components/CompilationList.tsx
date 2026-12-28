'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { Layers } from 'lucide-react';
import { db, CurrentAffairCompilation } from '@/services/db';

/** Compilations the team has published for one period type. Shows nothing while there are none. */
export default function CompilationList({ type, heading }: { type: CurrentAffairCompilation['type']; heading: string }) {
  const [items, setItems] = useState<CurrentAffairCompilation[]>([]);

  useEffect(() => {
    let ignore = false;
    db.getCompilations(type)
      .then(list => { if (!ignore) setItems(list || []); })
      .catch(() => {});
    return () => { ignore = true; };
  }, [type]);

  if (items.length === 0) return null;

  return (
    <section className="space-y-3">
      <h2 className="text-sm font-heading font-black text-slate-900 dark:text-white">{heading}</h2>
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
        {items.map(item => (
          <Link
            key={item.id}
            href={`/current-affairs/compilation/${encodeURIComponent(item.id)}`}
            className="flex items-start gap-3 p-4 bg-white dark:bg-slate-900 border border-slate-200 dark:border-white/10 rounded-2xl hover:border-blue-500/50 transition-colors"
          >
            <Layers className="w-4 h-4 mt-0.5 text-blue-500 shrink-0" />
            <span className="min-w-0">
              <span className="block text-xs font-extrabold text-slate-900 dark:text-white">{item.title}</span>
              <span className="block text-[11px] text-slate-500 mt-1">{item.articleCount} articles{item.pdfs?.en || item.pdfs?.hi ? ' · read or download PDF' : ''}</span>
            </span>
          </Link>
        ))}
      </div>
    </section>
  );
}
