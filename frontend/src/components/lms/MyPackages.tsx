'use client';

import Link from 'next/link';
import { ChevronRight, Layers } from 'lucide-react';
import { useTranslation } from '@/context/LocaleContext';
import type { PurchasedPackage } from '@/services/auth';

/** The test series packages a student owns. Shows nothing when there are none. */
export default function MyPackages({ packages }: { packages: PurchasedPackage[] }) {
  const isHindi = useTranslation().locale === 'hi';
  if (packages.length === 0) return null;

  const packageName = (p: PurchasedPackage) => {
    if (p.type === 'INDIVIDUAL_TEST') return isHindi ? 'अलग से खरीदे टेस्ट' : 'Single tests';
    if (p.type === 'LEGACY_ENROLLMENT') return isHindi ? 'पूरी सीरीज़' : 'Full series';
    return p.title || `${p.type} Package`;
  };

  return (
    <section>
      <h2 className="text-gray-950 dark:text-white font-extrabold text-base sm:text-lg mb-4">{isHindi ? 'मेरी टेस्ट सीरीज़' : 'My Test Series'}</h2>
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        {packages.map(p => (
          <Link
            key={p.id}
            href={p.category.toLowerCase().includes('mains') ? '/student/mains' : `/student/prelims?series=${encodeURIComponent(p.seriesId)}`}
            className="group p-4 sm:p-5 rounded-2xl bg-white dark:bg-[#15171E] border border-gray-200 dark:border-white/10 hover:border-amber-500 shadow-xs hover:shadow-md transition-all flex items-center gap-3"
          >
            <span className="w-12 h-12 rounded-xl bg-amber-500 flex items-center justify-center shrink-0">
              <Layers className="w-5 h-5 text-slate-950" />
            </span>
            <span className="min-w-0 flex-1">
              <span className="block text-gray-950 dark:text-white text-sm font-bold break-words">{p.seriesTitle}</span>
              <span className="block text-amber-700 dark:text-amber-400 text-xs font-bold mt-0.5 break-words">
                {packageName(p)}{p.testCount > 0 && ` · ${p.testCount} ${isHindi ? 'टेस्ट' : p.testCount === 1 ? 'test' : 'tests'}`}
              </span>
              <span className="block text-gray-600 dark:text-gray-300 text-xs mt-0.5">
                {isHindi ? 'लिया गया' : 'Since'} {new Date(p.purchasedAt).toLocaleDateString(isHindi ? 'hi-IN' : 'en-IN', { day: 'numeric', month: 'short', year: 'numeric' })}
              </span>
            </span>
            <ChevronRight className="w-4 h-4 text-gray-400 group-hover:text-amber-600 shrink-0" />
          </Link>
        ))}
      </div>
    </section>
  );
}
