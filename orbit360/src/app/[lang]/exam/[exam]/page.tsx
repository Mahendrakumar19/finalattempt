import { notFound } from 'next/navigation';
import { dict, isLang, toExam } from '@/lib/i18n';
import { ListView, listMetadata } from '@/components/ListView';
import { pageParam } from '@/components/Pager';

export async function generateMetadata({ params, searchParams }: PageProps<'/[lang]/exam/[exam]'>) {
  const { lang, exam } = await params;
  const e = toExam(exam);
  if (!isLang(lang) || !e) return {};
  const t = dict(lang);
  return listMetadata(lang, `/exam/${e}`, t.examTitle(t.exams[e]), t.examMeta(t.exams[e]), pageParam((await searchParams).page));
}

export default async function ExamPage({ params, searchParams }: PageProps<'/[lang]/exam/[exam]'>) {
  const { lang, exam } = await params;
  const e = toExam(exam);
  if (!isLang(lang) || !e || exam !== e) notFound();
  const t = dict(lang);
  return <ListView lang={lang} path={`/exam/${e}`} title={t.examTitle(t.exams[e])} intro={t.examMeta(t.exams[e])} filters={{}} exam={e} page={pageParam((await searchParams).page)} showLens={false} />;
}
