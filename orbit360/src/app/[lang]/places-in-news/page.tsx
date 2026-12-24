import { notFound } from 'next/navigation';
import { dict, isLang, toExam } from '@/lib/i18n';
import { ListView, listMetadata } from '@/components/ListView';
import { pageParam } from '@/components/Pager';

export async function generateMetadata({ params, searchParams }: PageProps<'/[lang]/places-in-news'>) {
  const { lang } = await params;
  if (!isLang(lang)) return {};
  const t = dict(lang);
  return listMetadata(lang, '/places-in-news', t.sections.PLACES, t.placesMeta, pageParam((await searchParams).page));
}

export default async function PlacesPage({ params, searchParams }: PageProps<'/[lang]/places-in-news'>) {
  const { lang } = await params;
  if (!isLang(lang)) notFound();
  const sp = await searchParams;
  const t = dict(lang);
  return <ListView lang={lang} path="/places-in-news" title={t.sections.PLACES} intro={t.placesMeta} filters={{ section: 'PLACES' }} exam={toExam(sp.exam)} page={pageParam(sp.page)} images />;
}
