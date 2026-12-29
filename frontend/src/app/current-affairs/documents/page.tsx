'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { ArrowLeft, Download, FileText } from 'lucide-react';
import { db, CurrentAffairDocument } from '@/services/db';
import { useLocale } from '@/context/LocaleContext';

const KINDS = ['MAGAZINE', 'PRACTICE', 'NOTES', 'OTHER'] as const;
const TEXT = {
  en: {
    back: 'Back to Current Affairs', title: 'Magazines and PDFs', intro: 'Current affairs magazines, practice PDFs and notes from the Final Attempt team.',
    loading: 'Loading PDFs…', failed: 'The PDFs could not be loaded. Please try again.', retry: 'Try again', empty: 'No PDFs have been published yet.', download: 'Download PDF',
    kinds: { MAGAZINE: 'Magazines', PRACTICE: 'Practice PDFs', NOTES: 'Notes', OTHER: 'Other documents' },
    langs: { en: 'English', hi: 'Hindi', both: 'English and Hindi' }, pages: (n: number) => (n === 1 ? '1 page' : `${n} pages`),
  },
  hi: {
    back: 'करेंट अफेयर्स पर वापस', title: 'पत्रिकाएँ और PDF', intro: 'फ़ाइनल अटेम्प्ट टीम की करेंट अफेयर्स पत्रिकाएँ, अभ्यास PDF और नोट्स।',
    loading: 'PDF लोड हो रही हैं…', failed: 'PDF लोड नहीं हो सकीं। कृपया फिर से प्रयास करें।', retry: 'फिर से प्रयास करें', empty: 'अभी कोई PDF प्रकाशित नहीं हुई है।', download: 'PDF डाउनलोड करें',
    kinds: { MAGAZINE: 'पत्रिकाएँ', PRACTICE: 'अभ्यास PDF', NOTES: 'नोट्स', OTHER: 'अन्य दस्तावेज़' },
    langs: { en: 'अंग्रेज़ी', hi: 'हिंदी', both: 'अंग्रेज़ी और हिंदी' }, pages: (n: number) => `${n} पृष्ठ`,
  },
};
const size = (b: number) => (b > 1048576 ? `${(b / 1048576).toFixed(1)} MB` : `${Math.max(1, Math.round(b / 1024))} KB`);

export default function CurrentAffairDocumentsPage() {
  const { locale } = useLocale();
  const lang = locale === 'hi' ? 'hi' : 'en';
  const t = TEXT[lang];
  const [docs, setDocs] = useState<CurrentAffairDocument[] | null>(null);
  const [failed, setFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    let ignore = false;
    db.getCurrentAffairDocuments()
      .then(list => { if (!ignore) { setDocs(list); setFailed(false); } })
      .catch(() => { if (!ignore) setFailed(true); });
    return () => { ignore = true; };
  }, [attempt]);

  return (
    <div className="max-w-5xl mx-auto px-4 sm:px-6 py-10 font-body space-y-8">
      <Link href={lang === 'hi' ? '/current-affairs-hindi' : '/current-affairs'} className="text-sm font-bold text-amber-700 dark:text-amber-400 flex items-center gap-1 w-fit">
        <ArrowLeft className="w-4 h-4" /> {t.back}
      </Link>
      <div className="border-b border-slate-200 dark:border-white/10 pb-4">
        <h1 className="text-3xl font-heading font-black text-slate-900 dark:text-white">{t.title}</h1>
        <p className="text-sm text-slate-600 dark:text-slate-400 mt-1">{t.intro}</p>
      </div>
      {failed ? (
        <div className="text-sm text-slate-600 dark:text-slate-400 space-y-3">
          <p>{t.failed}</p>
          <button onClick={() => setAttempt(n => n + 1)} className="px-4 py-2 rounded-xl border border-slate-300 dark:border-white/20 font-bold cursor-pointer">{t.retry}</button>
        </div>
      ) : docs === null ? <p className="text-sm text-slate-500">{t.loading}</p>
        : docs.length === 0 ? <p className="text-sm text-slate-500">{t.empty}</p>
        : KINDS.map(kind => {
          const list = docs.filter(d => d.kind === kind);
          if (!list.length) return null;
          return (
            <section key={kind} className="space-y-3">
              <h2 className="text-xl font-heading font-black text-slate-900 dark:text-white">{t.kinds[kind]}</h2>
              <ul className="grid grid-cols-1 md:grid-cols-2 gap-3">
                {list.map(d => (
                  <li key={d.id} className="flex flex-col gap-3 p-4 bg-white dark:bg-slate-900 border border-slate-200 dark:border-white/10 rounded-2xl">
                    <div className="flex items-start gap-3 flex-1">
                      <FileText className="w-5 h-5 mt-0.5 text-amber-700 dark:text-amber-400 shrink-0" />
                      <div className="min-w-0">
                        <h3 className="text-sm font-extrabold text-slate-900 dark:text-white break-words">{d.title}</h3>
                        <p className="text-xs text-slate-600 dark:text-slate-400 mt-1">
                          {new Date(`${d.date}T00:00:00`).toLocaleDateString(lang === 'hi' ? 'hi-IN' : 'en-IN', { day: 'numeric', month: 'long', year: 'numeric' })} · {t.langs[d.lang]} · {t.pages(d.pages)} · {size(d.bytes)}
                        </p>
                      </div>
                    </div>
                    <a href={d.url} target="_blank" rel="noopener" type="application/pdf" aria-label={`${t.download}: ${d.title}`} className="inline-flex items-center gap-1.5 w-fit px-4 py-2.5 bg-amber-500 hover:bg-amber-600 text-slate-950 font-bold rounded-xl text-xs">
                      <Download className="w-4 h-4" /> {t.download}
                    </a>
                  </li>
                ))}
              </ul>
            </section>
          );
        })}
    </div>
  );
}
