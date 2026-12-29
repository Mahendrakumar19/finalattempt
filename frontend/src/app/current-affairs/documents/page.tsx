'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import Image from 'next/image';
import { ArrowLeft, Download, FileText } from 'lucide-react';
import { db, CurrentAffairDocument } from '@/services/db';
import { useLocale } from '@/context/LocaleContext';

const KINDS = ['MAGAZINE', 'PRACTICE', 'NOTES', 'OTHER'] as const;
type Kind = (typeof KINDS)[number];
type Lang = CurrentAffairDocument['lang'];
const TEXT = {
  en: {
    back: 'Back to Current Affairs', title: 'Magazines and PDFs', intro: 'Current affairs magazines, practice PDFs and notes from the Final Attempt team.',
    loading: 'Loading PDFs…', failed: 'The PDFs could not be loaded. Please try again.', retry: 'Try again', empty: 'No PDFs have been published yet.',
    download: 'Download', latest: 'Latest', free: 'Free PDF', cover: (title: string) => `Cover of ${title}`,
    group: (lang: Lang, kind: Kind) => `${{ en: 'English', hi: 'Hindi', both: 'English and Hindi' }[lang]} ${{ MAGAZINE: 'Magazine', PRACTICE: 'Practice PDFs', NOTES: 'Notes', OTHER: 'Documents' }[kind]}`,
    count: (kind: Kind, n: number) => (kind === 'MAGAZINE' ? (n === 1 ? '1 issue' : `${n} issues`) : n === 1 ? '1 PDF' : `${n} PDFs`),
    langs: { en: 'English', hi: 'Hindi', both: 'English and Hindi' }, pages: (n: number) => (n === 1 ? '1 page' : `${n} pages`),
  },
  hi: {
    back: 'करेंट अफेयर्स पर वापस', title: 'पत्रिकाएँ और PDF', intro: 'फ़ाइनल अटेम्प्ट टीम की करेंट अफेयर्स पत्रिकाएँ, अभ्यास PDF और नोट्स।',
    loading: 'PDF लोड हो रही हैं…', failed: 'PDF लोड नहीं हो सकीं। कृपया फिर से प्रयास करें।', retry: 'फिर से प्रयास करें', empty: 'अभी कोई PDF प्रकाशित नहीं हुई है।',
    download: 'डाउनलोड करें', latest: 'नवीनतम', free: 'निःशुल्क PDF', cover: (title: string) => `${title} का आवरण`,
    group: (lang: Lang, kind: Kind) => `${{ en: 'अंग्रेज़ी', hi: 'हिंदी', both: 'अंग्रेज़ी और हिंदी' }[lang]} ${{ MAGAZINE: 'पत्रिका', PRACTICE: 'अभ्यास PDF', NOTES: 'नोट्स', OTHER: 'दस्तावेज़' }[kind]}`,
    count: (kind: Kind, n: number) => (kind === 'MAGAZINE' ? `${n} अंक` : `${n} PDF`),
    langs: { en: 'अंग्रेज़ी', hi: 'हिंदी', both: 'अंग्रेज़ी और हिंदी' }, pages: (n: number) => `${n} पृष्ठ`,
  },
};

/** Covers stored on this site's backend go through the same-origin /api proxy, so the image optimizer can read them. */
const coverSrc = (url: string) => {
  try {
    const u = new URL(url);
    return u.pathname.startsWith('/api/files/') ? u.pathname : url;
  } catch { return url; }
};

function Cover({ doc, alt, kindLabel }: { doc: CurrentAffairDocument; alt: string; kindLabel: string }) {
  if (doc.cover) {
    return <Image src={coverSrc(doc.cover)} alt={alt} fill sizes="(min-width: 1024px) 240px, (min-width: 640px) 30vw, 45vw" className="object-cover" />;
  }
  // No cover uploaded: a plain card in the site's colours with the title on it
  return (
    <div className="absolute inset-0 flex flex-col justify-between p-4 pt-12 bg-gradient-to-br from-slate-900 via-slate-800 to-amber-900 text-white">
      <div className="space-y-2">
        <FileText className="w-7 h-7 text-amber-400" aria-hidden />
        <p className="font-heading font-black text-lg leading-tight break-words line-clamp-4">{doc.title}</p>
        <p className="text-[11px] font-bold text-slate-300">{kindLabel}</p>
      </div>
      <span className="text-[10px] font-black uppercase tracking-[0.2em] text-amber-400 border-t border-white/15 pt-2">Final Attempt</span>
    </div>
  );
}

/** One group per type and language, the reader's own language first; each list is newest first, as the server sends it. */
function groups(docs: CurrentAffairDocument[], reader: 'en' | 'hi') {
  const langs: Lang[] = reader === 'hi' ? ['hi', 'both', 'en'] : ['en', 'both', 'hi'];
  return KINDS.flatMap(kind => langs.map(lang => ({ kind, lang, list: docs.filter(d => d.kind === kind && d.lang === lang) })))
    .filter(g => g.list.length > 0);
}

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
        : groups(docs, lang).map(({ kind, lang: docLang, list }) => {
          const heading = t.group(docLang, kind);
          return (
            <section key={`${kind}-${docLang}`} className="space-y-4" aria-labelledby={`group-${kind}-${docLang}`}>
              <div className="flex flex-wrap items-center gap-3">
                <h2 id={`group-${kind}-${docLang}`} className="text-xl sm:text-2xl font-heading font-black text-slate-900 dark:text-white">{heading}</h2>
                <span className="text-xs font-bold px-3 py-1 rounded-full bg-slate-100 dark:bg-white/10 text-slate-600 dark:text-slate-300">{t.count(kind, list.length)}</span>
              </div>
              <ul className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-4 sm:gap-5">
                {list.map((d, i) => (
                  <li key={d.id} className="flex flex-col p-3 bg-white dark:bg-slate-900 border border-slate-200 dark:border-white/10 rounded-2xl shadow-sm hover:shadow-md transition-shadow">
                    <div className="relative aspect-[3/4] rounded-xl overflow-hidden bg-slate-100 dark:bg-slate-800">
                      <Cover doc={d} alt={t.cover(d.title)} kindLabel={heading} />
                      {i === 0 && <span className="absolute top-2 left-2 px-2.5 py-1 rounded-md bg-red-600 text-white text-[11px] font-black uppercase tracking-wide shadow">{t.latest}</span>}
                    </div>
                    <div className="flex-1 text-center pt-3 pb-3 space-y-1">
                      <h3 className="text-sm sm:text-base font-heading font-extrabold text-slate-900 dark:text-white break-words leading-snug">{d.title}</h3>
                      <p className="text-xs text-slate-500 dark:text-slate-400">{t.langs[d.lang]} · {t.free}</p>
                      <p className="text-[11px] text-slate-400 dark:text-slate-500">
                        {new Date(`${d.date}T00:00:00`).toLocaleDateString(lang === 'hi' ? 'hi-IN' : 'en-IN', { day: 'numeric', month: 'short', year: 'numeric' })} · {t.pages(d.pages)}
                      </p>
                    </div>
                    <a href={d.url} target="_blank" rel="noopener" type="application/pdf" aria-label={`${t.download}: ${d.title}`} className="inline-flex items-center justify-center gap-1.5 w-full px-4 py-2.5 bg-amber-500 hover:bg-amber-600 text-slate-950 font-bold rounded-xl text-sm">
                      <Download className="w-4 h-4" aria-hidden /> {t.download}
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
