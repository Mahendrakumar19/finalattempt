import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { dict, href, isLang } from '@/lib/i18n';
import { Header, Footer } from '@/components/Header';

export async function generateMetadata({ params }: PageProps<'/[lang]/signin-error'>): Promise<Metadata> {
  const { lang } = await params;
  if (!isLang(lang)) return {};
  return { title: dict(lang).signinErrorTitle, robots: { index: false, follow: false } };
}

export default async function SignInError({ params }: PageProps<'/[lang]/signin-error'>) {
  const { lang } = await params;
  if (!isLang(lang)) notFound();
  const t = dict(lang);
  return (
    <>
      <Header lang={lang} path="/signin-error" />
      <main id="main" className="wrap" style={{ paddingTop: 50, paddingBottom: 50 }}>
        <div className="article">
          <h1>{t.signinErrorTitle}</h1>
          <p className="lede">{t.signinErrorBody}</p>
          <p className="actions">
            <a className="btn" href={`/api/auth/login?lang=${lang}&next=${encodeURIComponent(href(lang, '/'))}`} rel="nofollow">{t.signInWithFA}</a>
            <a className="btn ghost" href={href(lang, '/')}>{t.goHome}</a>
          </p>
        </div>
      </main>
      <Footer lang={lang} />
    </>
  );
}
