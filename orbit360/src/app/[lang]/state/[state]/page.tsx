import { notFound } from 'next/navigation';
import { dict, isLang } from '@/lib/i18n';
import { ListView, listMetadata } from '@/components/ListView';
import { pageParam } from '@/components/Pager';

const STATES: Record<string, string> = { bihar: 'BIHAR', 'uttar-pradesh': 'UP', 'arunachal-pradesh': 'ARUNACHAL' };

export async function generateMetadata({ params, searchParams }: PageProps<'/[lang]/state/[state]'>) {
  const { lang, state } = await params;
  const code = STATES[state];
  if (!isLang(lang) || !code) return {};
  const t = dict(lang);
  return listMetadata(lang, `/state/${state}`, t.stateTitle(t.states[code]), t.stateMeta(t.states[code]), pageParam((await searchParams).page));
}

export default async function StatePage({ params, searchParams }: PageProps<'/[lang]/state/[state]'>) {
  const { lang, state } = await params;
  const code = STATES[state];
  if (!isLang(lang) || !code) notFound();
  const t = dict(lang);
  return <ListView lang={lang} path={`/state/${state}`} title={t.stateTitle(t.states[code])} intro={t.stateMeta(t.states[code])} filters={{ category: code }} page={pageParam((await searchParams).page)} showLens={false} />;
}
