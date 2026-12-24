import { redirect, notFound } from 'next/navigation';
import { href, isLang, toExam } from '@/lib/i18n';
import { getDay, NotFound } from '@/lib/api';
import { dict } from '@/lib/i18n';

// /daily always opens the newest edition at its own dated address
export default async function DailyLatest({ params, searchParams }: PageProps<'/[lang]/daily'>) {
  const { lang } = await params;
  if (!isLang(lang)) notFound();
  const exam = toExam((await searchParams).exam);
  let date: string | null = null;
  try { date = (await getDay('latest', lang)).date; } catch (e) { if (!(e instanceof NotFound)) throw e; }
  if (!date) return <p className="empty" style={{ margin: 24 }}>{dict(lang).noEdition}</p>;
  redirect(href(lang, `/daily/${date}`, exam));
}
