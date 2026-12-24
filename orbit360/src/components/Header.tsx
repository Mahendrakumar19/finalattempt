import Link from 'next/link';
import Image from 'next/image';
import { OrbitMark } from '@/components/OrbitMark';
import { dict, href, type Exam, type Lang } from '@/lib/i18n';
import { AccountMenu } from './Account';
import { SiteBanners, SiteSocials } from './SiteBits';

/** `path` is the page's address without the language prefix, so the switch keeps the reader on the same page. */
export function Header({ lang, path, exam }: { lang: Lang; path: string; exam?: Exam }) {
  const t = dict(lang);
  const other: Lang = lang === 'en' ? 'hi' : 'en';
  return (
    <>
    <header className="site-head">
      <div className="wrap head-row">
        <Link href={href(lang, '/')} className="brand" aria-label={`${t.siteName}, ${t.nav.home}`}>
          <Image src="/logo-wide.webp" alt="orbit360.in" width={152} height={40} priority />
        </Link>
        <nav className="main-nav" aria-label={t.siteName}>
          <Link href={href(lang, '/', exam)}>{t.nav.home}</Link>
          <Link href={href(lang, '/daily', exam)}>{t.nav.daily}</Link>
          <Link href={href(lang, '/archive')}>{t.nav2.archive}</Link>
          <Link href={href(lang, '/quiz')}>{t.nav2.quiz}</Link>
          <Link href={href(lang, '/places-in-news', exam)}>{t.nav2.places}</Link>
          <Link href={href(lang, '/videos')}>{t.nav2.videos}</Link>
          <Link href={href(lang, '/search', exam)}>{t.nav2.search}</Link>
        </nav>
        <div className="head-tools">
          <span className="pill on" aria-current="true">{lang === 'en' ? 'EN' : 'हिं'}</span>
          <Link className="pill" href={href(other, path, exam)} hrefLang={other} lang={other} aria-label={t.switchLabel}>
            {t.switchTo}
          </Link>
          <AccountMenu lang={lang} />
        </div>
      </div>
    </header>
    <SiteBanners lang={lang} path={path} />
    </>
  );
}

/** Exam filter as plain links, so it works without JavaScript and every view has its own address. */
export function ExamLens({ lang, path, exam }: { lang: Lang; path: string; exam?: Exam }) {
  const t = dict(lang);
  const options: (Exam | undefined)[] = [undefined, 'upsc', 'bpsc', 'uppsc', 'pcs'];
  return (
    <div className="lens" role="navigation" aria-label={t.myExam}>
      <div className="wrap lens-row">
        <b>{t.myExam}:</b>
        {options.map(x => (
          <Link key={x || 'all'} href={href(lang, path, x)} className={x === exam ? 'on' : ''} aria-current={x === exam ? 'page' : undefined} rel="nofollow">
            {t.exams[x || 'all']}
          </Link>
        ))}
      </div>
    </div>
  );
}

export function Footer({ lang }: { lang: Lang }) {
  const t = dict(lang);
  const col = (title: string, links: [string, string][]) => (
    <nav aria-label={title}>
      <h2>{title}</h2>
      <ul>{links.map(([p, label]) => <li key={p}><Link href={href(lang, p)}>{label}</Link></li>)}</ul>
    </nav>
  );
  return (
    <footer className="site-foot">
      <div className="wrap foot-grid">
        <div className="foot-brand">
          <div className="foot-mark"><OrbitMark id="ft" size={56} /><span className="wordmark">orbit<span>360</span></span></div>
          <p><b>Orbit360</b> · {t.initiative}</p>
          <p>{t.footerAbout}</p>
        </div>
        {col(t.sectionsNav, [['/section/national', t.sections.NATIONAL], ['/section/international', t.sections.INTERNATIONAL], ['/section/editorial', t.sections.EDITORIAL], ['/places-in-news', t.sections.PLACES]])}
        {col(t.examsNav, [['/exam/upsc', 'UPSC'], ['/exam/bpsc', 'BPSC'], ['/exam/uppsc', 'UPPSC'], ['/exam/pcs', t.exams.pcs]])}
        {col(t.statesNav, [['/state/bihar', t.states.BIHAR], ['/state/uttar-pradesh', t.states.UP], ['/state/arunachal-pradesh', t.states.ARUNACHAL]])}
        {col('Orbit360', [['/about', t.about], ['/privacy', t.privacy], ['/terms', t.terms]])}
        <SiteSocials lang={lang} />
      </div>
      <div className="wrap foot-base">© {new Date().getFullYear()} Final Attempt</div>
    </footer>
  );
}
