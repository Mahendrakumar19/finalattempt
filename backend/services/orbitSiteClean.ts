/**
 * Orbit360 site settings, edited from the FA admin ("Orbit360 site" tab).
 * One JSON row in orbit_settings (key 'site'). Everything is checked here, so the site can
 * render it without further checks: plain text only, https links only, fixed list sizes.
 */

export const ORBIT_PAGES = ['all', 'home', 'daily', 'news', 'quiz', 'videos', 'archive', 'places'] as const;
type Page = (typeof ORBIT_PAGES)[number];

export type Banner = { id: string; on: boolean; pages: Page[]; tone: 'info' | 'sun' | 'alert'; text: string; textHi: string; link: string; linkLabel: string; linkLabelHi: string; until: string };
export type Video = { id: string; title: string; titleHi: string; url: string; date: string; lang: 'both' | 'en' | 'hi' };
export type OrbitSite = {
  banners: Banner[];
  featuredSlug: string;
  promo: { on: boolean; imageUrl: string; link: string; alt: string; altHi: string };
  socials: { instagram: string; youtube: string; telegram: string; whatsapp: string; x: string; facebook: string };
  videos: Video[];
  updatedAt: string | null;
  updatedBy: string | null;
};

export const EMPTY_SITE: OrbitSite = {
  banners: [],
  featuredSlug: '',
  promo: { on: false, imageUrl: '', link: '', alt: '', altHi: '' },
  socials: { instagram: '', youtube: '', telegram: '', whatsapp: '', x: '', facebook: '' },
  videos: [],
  updatedAt: null,
  updatedBy: null,
};

const text = (v: unknown, max: number) => String(v ?? '').replace(/[\u0000-\u001F\u007F]/g, ' ').replace(/[<>]/g, '').trim().slice(0, max);
const id = (v: unknown) => (typeof v === 'string' && /^[A-Za-z0-9_-]{1,40}$/.test(v) ? v : Math.random().toString(36).slice(2, 10));
const date = (v: unknown) => (/^\d{4}-\d{2}-\d{2}$/.test(String(v)) ? String(v) : '');

/** https links, or a path on orbit360.in itself (/quiz). Anything else is dropped. */
export function safeLink(v: unknown): string {
  const s = String(v ?? '').trim().slice(0, 500);
  if (!s) return '';
  if (/^\/(?!\/)[A-Za-z0-9/_\-.?=&%#]*$/.test(s)) return s;
  try {
    const u = new URL(s);
    return u.protocol === 'https:' ? u.toString() : '';
  } catch {
    return '';
  }
}

/** A picture: https, or a path the FA backend serves (/api/files/…, /uploads/…). */
function safeImage(v: unknown): string {
  const s = String(v ?? '').trim().slice(0, 500);
  if (/^\/(api\/files|uploads)\/[A-Za-z0-9/_\-.]+$/.test(s)) return s;
  const l = safeLink(s);
  return l.startsWith('https://') ? l : '';
}

export function cleanSite(input: any): Omit<OrbitSite, 'updatedAt' | 'updatedBy'> {
  const b = Array.isArray(input?.banners) ? input.banners.slice(0, 10) : [];
  const v = Array.isArray(input?.videos) ? input.videos.slice(0, 40) : [];
  const s = input?.socials || {};
  const p = input?.promo || {};
  return {
    banners: b.map((x: any): Banner => {
      const pages = (Array.isArray(x?.pages) ? x.pages : []).filter((pg: any) => (ORBIT_PAGES as readonly string[]).includes(pg)) as Page[];
      return {
        id: id(x?.id), on: x?.on !== false, pages: pages.length ? [...new Set(pages)] : ['home'],
        tone: ['info', 'sun', 'alert'].includes(x?.tone) ? x.tone : 'sun',
        text: text(x?.text, 280), textHi: text(x?.textHi, 280),
        link: safeLink(x?.link), linkLabel: text(x?.linkLabel, 40), linkLabelHi: text(x?.linkLabelHi, 40),
        until: date(x?.until),
      };
    }).filter((x: Banner) => x.text || x.textHi),
    featuredSlug: /^[A-Za-z0-9_-]{1,200}$/.test(String(input?.featuredSlug || '')) ? String(input.featuredSlug) : '',
    promo: { on: !!p.on, imageUrl: safeImage(p.imageUrl), link: safeLink(p.link), alt: text(p.alt, 160), altHi: text(p.altHi, 160) },
    socials: {
      instagram: safeLink(s.instagram), youtube: safeLink(s.youtube), telegram: safeLink(s.telegram),
      whatsapp: safeLink(s.whatsapp), x: safeLink(s.x), facebook: safeLink(s.facebook),
    },
    videos: v.map((x: any): Video => ({
      id: id(x?.id), title: text(x?.title, 160), titleHi: text(x?.titleHi, 160), url: safeLink(x?.url), date: date(x?.date),
      lang: ['en', 'hi'].includes(x?.lang) ? x.lang : 'both',
    })).filter((x: Video) => x.url && x.url.startsWith('https://') && (x.title || x.titleHi)),
  };
}

