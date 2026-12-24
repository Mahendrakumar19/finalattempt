import Link from 'next/link';
import { dict, formatDate, href, type Lang } from '@/lib/i18n';
import { getSite, mediaUrl, type SitePage, type SiteVideo } from '@/lib/api';

/** Which admin page group an address belongs to, for banners. */
export function pageOf(path: string): SitePage | null {
  if (path === '/' || path === '') return 'home';
  if (path.startsWith('/daily')) return 'daily';
  if (path.startsWith('/news')) return 'news';
  if (path.startsWith('/quiz')) return 'quiz';
  if (path.startsWith('/videos')) return 'videos';
  if (/^\/(archive|weekly|monthly|yearly)/.test(path)) return 'archive';
  if (path.startsWith('/places-in-news')) return 'places';
  return null;
}

const istToday = () => new Date(Date.now() + 5.5 * 3600e3).toISOString().slice(0, 10);
const isOurs = (link: string) => link.startsWith('/');

/** Banners the admin set for this page (or for every page). */
export async function SiteBanners({ lang, path }: { lang: Lang; path: string }) {
  const page = pageOf(path);
  const site = await getSite();
  const today = istToday();
  const list = site.banners.filter(b => b.on && (!b.until || b.until >= today) && (b.pages.includes('all') || (page && b.pages.includes(page))));
  if (!list.length) return null;
  return (
    <div className="banners">
      {list.map(b => {
        const text = (lang === 'hi' && b.textHi) || b.text || b.textHi;
        const label = (lang === 'hi' && b.linkLabelHi) || b.linkLabel || (lang === 'hi' ? 'देखें' : 'Open');
        return (
          <div key={b.id} className={`banner ${b.tone}`} role="note">
            <div className="wrap banner-row">
              <span>{text}</span>
              {b.link && (isOurs(b.link)
                ? <Link href={href(lang, b.link)}>{label} →</Link>
                : <a href={b.link} target="_blank" rel="noopener">{label} ↗</a>)}
            </div>
          </div>
        );
      })}
    </div>
  );
}

/** Sidebar picture with a link (a course, a book). */
export async function SitePromo({ lang }: { lang: Lang }) {
  const { promo } = await getSite();
  if (!promo.on || !promo.imageUrl) return null;
  const alt = (lang === 'hi' && promo.altHi) || promo.alt || '';
  // eslint-disable-next-line @next/next/no-img-element -- the picture is served by the FA media host
  const pic = <img src={mediaUrl(promo.imageUrl)} alt={alt} width={600} height={600} loading="lazy" decoding="async" />;
  return (
    <aside className="promo" aria-label={dict(lang).promoLabel}>
      {promo.link ? (isOurs(promo.link) ? <Link href={href(lang, promo.link)}>{pic}</Link> : <a href={promo.link} target="_blank" rel="noopener sponsored">{pic}</a>) : pic}
    </aside>
  );
}

const SOCIAL: [key: 'instagram' | 'youtube' | 'telegram' | 'whatsapp' | 'x' | 'facebook', label: string][] = [
  ['instagram', 'Instagram'], ['youtube', 'YouTube'], ['telegram', 'Telegram'], ['whatsapp', 'WhatsApp'], ['x', 'X'], ['facebook', 'Facebook'],
];

export async function SiteSocials({ lang }: { lang: Lang }) {
  const { socials } = await getSite();
  const list = SOCIAL.filter(([k]) => socials[k]);
  if (!list.length) return null;
  return (
    <nav aria-label={dict(lang).followUs} className="socials">
      <h2>{dict(lang).followUs}</h2>
      <ul>{list.map(([k, label]) => <li key={k}><a href={socials[k]} target="_blank" rel="noopener me">{label}</a></li>)}</ul>
    </nav>
  );
}

/** YouTube id from a watch, short or youtu.be link. */
function youTubeId(url: string): string | null {
  try {
    const u = new URL(url);
    if (u.hostname === 'youtu.be') return u.pathname.slice(1).split('/')[0] || null;
    if (/(^|\.)youtube\.com$/.test(u.hostname)) return u.searchParams.get('v') || u.pathname.match(/^\/(?:shorts|embed|live)\/([\w-]{6,})/)?.[1] || null;
  } catch { /* not a link */ }
  return null;
}

export function videosFor(lang: Lang, list: SiteVideo[]) {
  return list.filter(v => v.lang === 'both' || v.lang === lang).sort((a, b) => (b.date || '').localeCompare(a.date || ''));
}

/** Cards for the explainers the admin listed. */
export function OrbitVideos({ lang, videos }: { lang: Lang; videos: SiteVideo[] }) {
  const t = dict(lang);
  return (
    <div className="videos">
      {videos.map(v => {
        const yt = youTubeId(v.url);
        const title = (lang === 'hi' && v.titleHi) || v.title || v.titleHi;
        const insta = /instagram\.com/.test(v.url);
        return (
          <a key={v.id} className="video" href={v.url} target="_blank" rel="noopener noreferrer" aria-label={`${title}, ${t.watch}`}>
            <div className={`thumb${yt ? '' : ' thumb-brand'}`}>
              {yt
                // eslint-disable-next-line @next/next/no-img-element
                ? <img src={`https://i.ytimg.com/vi/${encodeURIComponent(yt)}/hqdefault.jpg`} alt="" loading="lazy" />
                : <b aria-hidden="true">▶ {insta ? 'Instagram' : t.watch}</b>}
            </div>
            <div className="body">
              <h3>{title}</h3>
              {v.date && <span className="meta">{formatDate(lang, v.date)}</span>}
            </div>
          </a>
        );
      })}
    </div>
  );
}
