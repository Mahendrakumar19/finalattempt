'use client';

import { useState } from 'react';
import { FileText } from 'lucide-react';
import { useTranslation } from '@/context/LocaleContext';
import { getQuizPdfs } from '@/services/auth';

const LABELS = [
  { key: 'questionPaperUrl', en: 'Question Paper (English)', hi: 'प्रश्न पत्र (अंग्रेज़ी)' },
  { key: 'questionPaperUrlHi', en: 'Question Paper (Hindi)', hi: 'प्रश्न पत्र (हिंदी)' },
  { key: 'solutionUrl', en: 'Explanation (English)', hi: 'व्याख्या (अंग्रेज़ी)' },
  { key: 'solutionUrlHi', en: 'Explanation (Hindi)', hi: 'व्याख्या (हिंदी)' },
];

/** "View PDF" for a Prelims test. The server decides who may open the files, so the links are asked for on click. */
export default function QuizPdfLinks({ quizId, accessToken }: { quizId: string; accessToken?: string | null }) {
  const { locale } = useTranslation();
  const isHindi = locale === 'hi';
  const [loading, setLoading] = useState(false);
  const [pdfs, setPdfs] = useState<Record<string, string> | null>(null);
  const [message, setMessage] = useState('');

  const load = async () => {
    setLoading(true);
    setMessage('');
    try {
      const token = accessToken || localStorage.getItem('access_token') || localStorage.getItem('token') || '';
      const res = await getQuizPdfs(quizId, token);
      if (res.success && res.data && Object.keys(res.data).length > 0) setPdfs(res.data);
      else if (res.code === 'SUBMIT_FIRST') setMessage(isHindi ? 'टेस्ट सबमिट करने के बाद PDF खुलेगी।' : 'The PDF will open after you submit this test.');
      else setMessage(res.error || (isHindi ? 'PDF अभी उपलब्ध नहीं है।' : 'The PDF is not available yet.'));
    } catch {
      setMessage(isHindi ? 'PDF नहीं खुल पाई। दोबारा कोशिश करें।' : 'The PDF could not be opened. Please try again.');
    } finally {
      setLoading(false);
    }
  };

  const chip = 'inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-blue-500/30 bg-blue-500/10 text-blue-700 dark:text-blue-300 text-xs font-bold hover:bg-blue-500/20 transition-colors';

  return (
    <div onClick={e => e.stopPropagation()} className="flex flex-wrap items-center gap-2">
      {pdfs ? (
        LABELS.filter(({ key }) => pdfs[key]).map(({ key, en, hi }) => (
          <a key={key} href={pdfs[key]} target="_blank" rel="noopener noreferrer" className={chip}>
            <FileText className="w-3.5 h-3.5 shrink-0" /> {isHindi ? hi : en}
          </a>
        ))
      ) : (
        <button type="button" onClick={load} disabled={loading} className={`${chip} cursor-pointer disabled:opacity-60`}>
          <FileText className="w-3.5 h-3.5 shrink-0" />
          {loading ? (isHindi ? 'खुल रही है…' : 'Opening…') : (isHindi ? 'PDF देखें' : 'View PDF')}
        </button>
      )}
      {message && <p className="w-full text-[11px] font-medium text-slate-500 dark:text-slate-400">{message}</p>}
    </div>
  );
}
