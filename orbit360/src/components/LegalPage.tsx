import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { href, isLang } from '@/lib/i18n';
import { legal, type LegalKey } from '@/lib/legal';
import { Header, Footer } from './Header';

export async function legalMetadata(key: LegalKey, params: Promise<{ lang: string }>): Promise<Metadata> {
  const { lang } = await params;
  if (!isLang(lang)) return {};
  const d = legal(key, lang);
  const path = `/${key}`;
  return { title: d.title, description: d.intro, alternates: { canonical: href(lang, path), languages: { en: path, hi: `/hi${path}`, 'x-default': path } } };
}

export async function LegalPage({ k, params }: { k: LegalKey; params: Promise<{ lang: string }> }) {
  const { lang } = await params;
  if (!isLang(lang)) notFound();
  const d = legal(k, lang);
  return (
    <>
      <Header lang={lang} path={`/${k}`} />
      <main id="main" className="wrap">
        <article className="article legal">
          <h1>{d.title}</h1>
          <p className="lede">{d.intro}</p>
          {d.sections.map(s => (
            <section key={s.h}>
              <h2>{s.h}</h2>
              {s.p.map(p => <p key={p.slice(0, 40)}>{p}</p>)}
            </section>
          ))}
        </article>
      </main>
      <Footer lang={lang} />
    </>
  );
}
