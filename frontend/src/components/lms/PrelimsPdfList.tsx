'use client';

import Link from 'next/link';
import { FileText, Lock } from 'lucide-react';
import { useTranslation } from '@/context/LocaleContext';
import QuizPdfLinks from '@/components/lms/QuizPdfLinks';

/** A PDF of a series that belongs to no online test */
export interface SeriesPdf {
  id: string;
  seriesId: string;
  title: string;
  kind: 'question-paper' | 'explanation';
  language: 'en' | 'hi';
  isFree?: boolean;
  /** Missing while the PDF is locked */
  url?: string;
  locked?: boolean;
}

/** An online or paper test with PDFs of its own */
export interface TestPdf {
  id: string;
  title: string;
  hasAccess: boolean;
  purchaseUrl: string;
}

interface Props {
  seriesPdfs: SeriesPdf[];
  testPdfs: TestPdf[];
  purchaseUrlOf: (seriesId: string) => string;
  accessToken?: string | null;
}

/** All Prelims PDFs of a student: question papers and explanations, apart from the online tests. */
export default function PrelimsPdfList({ seriesPdfs, testPdfs, purchaseUrlOf, accessToken }: Props) {
  const isHindi = useTranslation().locale === 'hi';
  const button = 'inline-flex items-center gap-1.5 px-4 py-2 rounded-xl text-xs font-extrabold transition-colors';

  const row = (key: string, title: string, note: string, action: React.ReactNode) => (
    <li key={key} className="p-4 sm:p-5 bg-[var(--card-bg)] border border-[var(--card-border)] rounded-2xl flex flex-col sm:flex-row sm:items-center gap-3">
      <div className="flex items-start gap-3 min-w-0 flex-1">
        <FileText className="w-5 h-5 text-amber-500 shrink-0 mt-0.5" />
        <div className="min-w-0">
          <h3 className="text-sm font-bold text-[var(--text-color)] break-words">{title}</h3>
          <p className="text-xs text-slate-500 mt-0.5">{note}</p>
        </div>
      </div>
      <div className="sm:shrink-0">{action}</div>
    </li>
  );

  const unlock = (href: string) => (
    <Link href={href} className={`${button} border border-amber-500/40 text-amber-700 dark:text-amber-400 hover:bg-amber-500/10`}>
      <Lock className="w-3.5 h-3.5" /> {isHindi ? 'सीरीज़ खरीदकर खोलें' : 'Buy the series to open'}
    </Link>
  );

  if (seriesPdfs.length + testPdfs.length === 0) {
    return (
      <div className="p-12 text-center bg-[var(--card-bg)] border border-[var(--card-border)] rounded-3xl space-y-3">
        <FileText className="w-10 h-10 text-slate-400 mx-auto" />
        <p className="text-sm font-bold text-[var(--text-color)]">{isHindi ? 'अभी कोई PDF अपलोड नहीं हुई है।' : 'No PDFs have been uploaded yet.'}</p>
      </div>
    );
  }

  return (
    <ul className="space-y-3">
      {seriesPdfs.map(pdf => {
        const kind = pdf.kind === 'explanation' ? (isHindi ? 'व्याख्या' : 'Explanation') : (isHindi ? 'प्रश्न पत्र' : 'Question paper');
        return row(
          pdf.id,
          pdf.title,
          `${kind} • ${pdf.language === 'hi' ? 'हिंदी' : 'English'}`,
          pdf.url ? (
            <a href={pdf.url} target="_blank" rel="noopener noreferrer" className={`${button} bg-amber-500 hover:bg-amber-600 text-slate-950`}>
              {isHindi ? 'PDF देखें' : 'View PDF'}
            </a>
          ) : unlock(purchaseUrlOf(pdf.seriesId))
        );
      })}
      {testPdfs.map(test => row(
        test.id,
        test.title,
        isHindi ? 'प्रश्न पत्र और व्याख्या' : 'Question paper and explanation',
        test.hasAccess ? <QuizPdfLinks quizId={test.id} accessToken={accessToken} /> : unlock(test.purchaseUrl)
      ))}
    </ul>
  );
}
