'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { useParams } from 'next/navigation';
import { ArrowLeft, Download } from 'lucide-react';
import { db, CurrentAffairCompilation } from '@/services/db';
import { useLocale } from '@/context/LocaleContext';
import PdfLetterhead, { triggerPdfDownload } from '@/components/PdfLetterhead';
import { articlePath, categoryLabel, groupByCategory } from '@/utils/caArticles';

const TEXT = {
  en: { back: 'Back to Current Affairs', loading: 'Loading compilation…', missing: 'This compilation was not found.', empty: 'The articles of this compilation are no longer published.', pdf: 'Download PDF', pdfOther: 'Download PDF (Hindi)', articles: 'articles' },
  hi: { back: 'करेंट अफेयर्स पर वापस', loading: 'संकलन लोड हो रहा है…', missing: 'यह संकलन नहीं मिला।', empty: 'इस संकलन के लेख अब प्रकाशित नहीं हैं।', pdf: 'PDF डाउनलोड करें', pdfOther: 'PDF डाउनलोड करें (अंग्रेज़ी)', articles: 'लेख' },
};

function formatDate(date: string, lang: 'en' | 'hi'): string {
  return new Date(`${date}T00:00:00`).toLocaleDateString(lang === 'hi' ? 'hi-IN' : 'en-IN', { day: 'numeric', month: 'short', year: 'numeric' });
}

/** These fields are plain text, but some older articles hold HTML in them. */
function plainLines(value?: string | null): string[] {
  return (value || '')
    .replace(/<\/(p|li|div|h\d)>|<br\s*\/?>/gi, '\n')
    .replace(/<[^>]*>/g, '')
    .replace(/&nbsp;/gi, ' ')
    .replace(/&amp;/gi, '&')
    .replace(/\*\*/g, '') // markdown bold left by AI drafts
    .split('\n')
    .map(line => line.replace(/^[\s•*-]+/, '').trim())
    .filter(Boolean);
}

export default function CompilationPage() {
  const params = useParams<{ id: string }>();
  const id = decodeURIComponent(params.id);
  const { locale } = useLocale();
  const lang = locale === 'hi' ? 'hi' : 'en';
  const t = TEXT[lang];

  const [loaded, setLoaded] = useState<{ key: string; data: CurrentAffairCompilation | null } | null>(null);
  const key = `${id}|${lang}`;

  useEffect(() => {
    let ignore = false;
    db.getCompilationByKey(id)
      .catch(() => null)
      .then(data => { if (!ignore) setLoaded({ key, data }); });
    return () => { ignore = true; };
  }, [id, key]);

  const loading = loaded?.key !== key;
  const compilation = loading ? null : loaded?.data;
  const hiddenTarget = lang === 'hi' ? 'english' : 'hindi';
  // The PDF an admin approved, in this language or else the other one. A compilation from before approvals has none: it is printed from this page, with the same watermark.
  const pdf = compilation?.pdfs?.[lang];
  const pdfUrl = pdf || compilation?.pdfs?.[lang === 'hi' ? 'en' : 'hi'];
  const pdfButton = 'no-print px-5 py-3 bg-amber-500 hover:bg-amber-600 text-slate-950 font-bold rounded-2xl text-xs flex items-center gap-1.5 transition-colors cursor-pointer shrink-0 w-fit';
  const articles = (compilation?.articles || []).filter(a => (a.publish_target || 'both') !== hiddenTarget);

  return (
    <div lang={lang} className="max-w-4xl mx-auto px-4 sm:px-6 lg:px-8 py-10 font-body space-y-8">
      <Link
        href={lang === 'hi' ? '/current-affairs-hindi' : '/current-affairs'}
        className="no-print text-xs font-bold text-amber-600 hover:text-amber-700 transition-colors flex items-center gap-1 w-fit"
      >
        <ArrowLeft className="w-3.5 h-3.5" />
        <span>{t.back}</span>
      </Link>

      {loading ? (
        <p className="text-sm text-slate-500">{t.loading}</p>
      ) : !compilation ? (
        <p className="text-sm text-slate-600 dark:text-slate-300 py-12 text-center">{t.missing}</p>
      ) : (
        <>
          <PdfLetterhead type="CURRENT_AFFAIRS" subtitle={compilation.title} date={`${formatDate(compilation.fromDate, lang)} – ${formatDate(compilation.toDate, lang)}`} />

          <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 border-b border-slate-200 dark:border-white/10 pb-5">
            <div>
              <h1 className="text-2xl sm:text-3xl font-heading font-black text-slate-900 dark:text-white leading-tight">{compilation.title}</h1>
              <p className="text-sm text-slate-500 dark:text-slate-400 mt-1">
                {formatDate(compilation.fromDate, lang)} – {formatDate(compilation.toDate, lang)} · {articles.length} {t.articles}
              </p>
            </div>
            {pdfUrl ? (
              <a href={pdfUrl} target="_blank" rel="noopener noreferrer" className={pdfButton}>
                <Download className="w-4 h-4" />
                <span>{pdf ? t.pdf : t.pdfOther}</span>
              </a>
            ) : articles.length > 0 && (
              <button type="button" onClick={() => triggerPdfDownload(compilation.title)} className={pdfButton}>
                <Download className="w-4 h-4" />
                <span>{t.pdf}</span>
              </button>
            )}
          </div>

          {articles.length === 0 && <p className="text-sm text-slate-600 dark:text-slate-300 py-8 text-center">{t.empty}</p>}

          {groupByCategory(articles).map(group => (
            <section key={group.category} className="space-y-5">
              <h2 className="text-lg font-heading font-black text-slate-900 dark:text-white border-b border-slate-200 dark:border-white/10 pb-2">
                {categoryLabel(group.category, lang)} ({group.articles.length})
              </h2>
              {group.articles.map(art => {
                // Why in news and key highlights are only written in English
                const why = lang === 'en' ? plainLines(art.whyInNews) : [];
                const points = lang === 'en' ? plainLines(art.keyHighlights) : [];
                return (
                  <article key={art.id} className="space-y-2 break-inside-avoid">
                    <p className="text-xs text-slate-500">{formatDate(art.publishedDate, lang)}</p>
                    <h3 className="text-base font-bold text-slate-900 dark:text-white leading-snug">
                      <Link href={`${articlePath(art)}${lang === 'hi' ? '?lang=hi' : ''}`} className="hover:text-amber-600 transition-colors">
                        {art.title}
                      </Link>
                    </h3>
                    <p className="text-sm text-slate-700 dark:text-slate-300 leading-relaxed">{art.summary}</p>
                    {why.length > 0 && (
                      <p className="text-sm text-slate-700 dark:text-slate-300 leading-relaxed"><strong>Why in news:</strong> {why.join(' ')}</p>
                    )}
                    {points.length > 0 && (
                      <div className="text-sm text-slate-700 dark:text-slate-300 leading-relaxed">
                        <strong>Key points</strong>
                        <ul className="list-disc pl-5 mt-1 space-y-1">{points.map((point, i) => <li key={i}>{point}</li>)}</ul>
                      </div>
                    )}
                  </article>
                );
              })}
            </section>
          ))}
          <p className="print:hidden border-t border-slate-200 dark:border-white/10 pt-5 text-sm text-slate-600 dark:text-slate-300">
            {lang === 'hi' ? 'यह पत्रिका कैसी लगी?' : 'What do you think of this magazine?'}{' '}
            <Link href="/current-affairs/feedback" className="font-bold text-[#8B1A2B] dark:text-[#F28C00] underline">{lang === 'hi' ? 'अपनी राय दें' : 'Give feedback'}</Link>
          </p>
        </>
      )}
    </div>
  );
}
