import Link from 'next/link';
import { headers } from 'next/headers';
import { dict } from '@/lib/i18n';
import { Header, Footer } from '@/components/Header';

// Not-found pages get no params, so the language comes from the address the visitor typed
export default async function NotFoundPage() {
  const lang = /^\/hi(\/|$)/.test((await headers()).get('x-orbit-path') || '') ? 'hi' : 'en';
  const t = dict(lang);
  return (
    <>
      <Header lang={lang} path="/" />
      <main id="main" className="wrap" style={{ paddingTop: 60, paddingBottom: 60 }}>
        <div className="article">
          <h1>{t.notFoundTitle}</h1>
          <p className="lede">{t.notFoundBody}</p>
          <p><Link className="btn" href={lang === 'hi' ? '/hi' : '/'}>{t.goHome}</Link></p>
        </div>
      </main>
      <Footer lang={lang} />
    </>
  );
}
