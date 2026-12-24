import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { dict, isLang } from '@/lib/i18n';
import { Header, Footer } from '@/components/Header';
import { SavedList, QuizHistory } from '@/components/Account';

export async function generateMetadata({ params }: PageProps<'/[lang]/saved'>): Promise<Metadata> {
  const { lang } = await params;
  if (!isLang(lang)) return {};
  return { title: dict(lang).savedTitle, robots: { index: false, follow: false } };
}

export default async function SavedPage({ params }: PageProps<'/[lang]/saved'>) {
  const { lang } = await params;
  if (!isLang(lang)) notFound();
  return (
    <>
      <Header lang={lang} path="/saved" />
      <main id="main" className="wrap stack">
        <h1>{dict(lang).savedTitle}</h1>
        <SavedList lang={lang} />
        <QuizHistory lang={lang} />
      </main>
      <Footer lang={lang} />
    </>
  );
}
