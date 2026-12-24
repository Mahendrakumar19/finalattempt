import { notFound } from 'next/navigation';
import { dict, isLang, toExam } from '@/lib/i18n';
import { ListView, listMetadata } from '@/components/ListView';
import { pageParam } from '@/components/Pager';

const SECTIONS: Record<string, string> = { national: 'NATIONAL', international: 'INTERNATIONAL', editorial: 'EDITORIAL' };

export async function generateMetadata({ params, searchParams }: PageProps<'/[lang]/section/[section]'>) {
  const { lang, section } = await params;
  const code = SECTIONS[section];
  if (!isLang(lang) || !code) return {};
  const t = dict(lang);
  return listMetadata(lang, `/section/${section}`, t.sectionTitle(t.sections[code]), t.sectionMeta(t.sections[code]), pageParam((await searchParams).page));
}

export default async function SectionPage({ params, searchParams }: PageProps<'/[lang]/section/[section]'>) {
  const { lang, section } = await params;
  const code = SECTIONS[section];
  if (!isLang(lang) || !code) notFound();
  const sp = await searchParams;
  const t = dict(lang);
  return <ListView lang={lang} path={`/section/${section}`} title={t.sectionTitle(t.sections[code])} intro={t.sectionMeta(t.sections[code])} filters={{ section: code }} exam={toExam(sp.exam)} page={pageParam(sp.page)} />;
}
