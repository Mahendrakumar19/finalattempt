import Link from 'next/link';
import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { dict, formatDate, formatMonth, href, isLang, type Lang } from '@/lib/i18n';
import { getCompilations, getDocuments, getEditions, type Compilation, type OrbitDocument } from '@/lib/api';
import { Header, Footer } from '@/components/Header';
import { compPath, periodLabel } from '@/components/Compilation';

export async function generateMetadata({ params }: PageProps<'/[lang]/archive'>): Promise<Metadata> {
  const { lang } = await params;
  if (!isLang(lang)) return {};
  const t = dict(lang);
  return {
    title: t.archiveTitle, description: t.archiveMeta,
    alternates: { canonical: href(lang, '/archive'), languages: { en: '/archive', hi: '/hi/archive', 'x-default': '/archive' } },
  };
}

const istToday = () => new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Kolkata' }).format(new Date());
const shiftMonth = (m: string, by: number) => {
  const [y, mo] = m.split('-').map(Number);
  const d = new Date(Date.UTC(y, mo - 1 + by, 1));
  return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, '0')}`;
};

function Calendar({ lang, month, days }: { lang: Lang; month: string; days: Map<string, number> }) {
  const t = dict(lang);
  const [y, m] = month.split('-').map(Number);
  const first = (new Date(Date.UTC(y, m - 1, 1)).getUTCDay() + 6) % 7; // Monday first
  const count = new Date(Date.UTC(y, m, 0)).getUTCDate();
  const today = istToday();
  const thisMonth = today.slice(0, 7);
  return (
    <section className="box" aria-labelledby="cal">
      <div className="cal-head">
        <Link className="btn ghost" href={`${href(lang, '/archive')}?month=${shiftMonth(month, -1)}`} aria-label={t.prevMonth} rel="nofollow">←</Link>
        <b id="cal">{formatMonth(lang, month)}</b>
        {month < thisMonth
          ? <Link className="btn ghost" href={`${href(lang, '/archive')}?month=${shiftMonth(month, 1)}`} aria-label={t.nextMonth} rel="nofollow">→</Link>
          : <span style={{ width: 44 }} />}
      </div>
      <div className="cal">
        {t.weekdaysShort.map(d => <span key={d} className="h" aria-hidden="true">{d}</span>)}
        {Array.from({ length: first }, (_, i) => <span key={`b${i}`} />)}
        {Array.from({ length: count }, (_, i) => {
          const date = `${month}-${String(i + 1).padStart(2, '0')}`;
          const n = days.get(date);
          const cls = `d${date === today ? ' today' : ''}`;
          return n
            ? <Link key={date} className={cls} href={href(lang, `/daily/${date}`)} aria-label={`${formatDate(lang, date)}: ${t.storiesCount(n)}`}>{i + 1}</Link>
            : <span key={date} className={cls}>{i + 1}</span>;
        })}
      </div>
      <p style={{ marginTop: 10 }}>{t.calendarHint}</p>
    </section>
  );
}

function CompList({ lang, title, list }: { lang: Lang; title: string; list: Compilation[] }) {
  const t = dict(lang);
  if (list.length === 0) return null;
  return (
    <section className="box" aria-label={title}>
      <h2>{title}</h2>
      <div className="comp-list">
        {list.slice(0, 12).map(c => (
          <div key={c.type + c.periodKey} className="comp">
            <h3><Link href={href(lang, compPath(c))}>{periodLabel(lang, c)}</Link></h3>
            <span className="meta">{t.storiesCount(c.articleCount)}{c.pdfUrl ? <> · <a href={c.pdfUrl} target="_blank" rel="noopener" type="application/pdf">{t.pdf}</a></> : c.pdfOtherLang ? <> · <a href={c.pdfOtherLang.url} target="_blank" rel="noopener" hrefLang={c.pdfOtherLang.lang} type="application/pdf">{t.pdfOther}</a></> : null}</span>
          </div>
        ))}
      </div>
    </section>
  );
}

function DocList({ lang, title, list }: { lang: Lang; title: string; list: OrbitDocument[] }) {
  const t = dict(lang);
  if (list.length === 0) return null;
  return (
    <section className="box" aria-label={title}>
      <h2>{title}</h2>
      <div className="comp-list">
        {list.map(d => (
          <div key={d.id} className="comp">
            <h3><a href={d.url} target="_blank" rel="noopener" type="application/pdf">{d.title}</a></h3>
            <span className="meta">{formatDate(lang, d.date)} · {t.docLangs[d.lang]} · {t.pagesCount(d.pages)} · {t.pdf}</span>
          </div>
        ))}
      </div>
    </section>
  );
}

export default async function ArchivePage({ params, searchParams }: PageProps<'/[lang]/archive'>) {
  const { lang } = await params;
  if (!isLang(lang)) notFound();
  const t = dict(lang);
  const raw = String((await searchParams).month || '');
  const month = /^\d{4}-(0[1-9]|1[0-2])$/.test(raw) && raw <= istToday().slice(0, 7) ? raw : istToday().slice(0, 7);
  const [editions, comps, docs] = await Promise.all([getEditions(month, lang), getCompilations(lang), getDocuments(lang)]);
  const days = new Map(editions.map(e => [e.date, e.count]));
  const by = (type: string) => comps.filter(c => c.type === type);

  return (
    <>
      <Header lang={lang} path="/archive" />
      <main id="main" className="wrap stack">
        <h1>{t.archiveTitle}</h1>
        <div className="g2">
          <Calendar lang={lang} month={month} days={days} />
          <aside className="side">
            {comps.length === 0 && docs.length === 0 && <p className="empty">{t.noCompilations}</p>}
            <CompList lang={lang} title={t.compTypes.MONTHLY} list={by('MONTHLY')} />
            <CompList lang={lang} title={t.compTypes.WEEKLY} list={by('WEEKLY')} />
            <CompList lang={lang} title={t.compTypes.YEARLY} list={by('YEARLY')} />
            {['MAGAZINE', 'PRACTICE', 'NOTES', 'OTHER'].map(k => <DocList key={k} lang={lang} title={t.docKinds[k]} list={docs.filter(d => d.kind === k)} />)}
          </aside>
        </div>
      </main>
      <Footer lang={lang} />
    </>
  );
}
