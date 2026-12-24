import { ImageResponse } from 'next/og';
import 'server-only';
import { ogFonts } from '@/lib/ogFonts';

const API = (process.env.ORBIT_API_URL || 'http://127.0.0.1:5000').replace(/\/+$/, '');
const CACHE = 'public, max-age=86400, s-maxage=86400, stale-while-revalidate=604800';

/** Hindi card drawn by Chrome on the backend, which joins Devanagari letters correctly. Null on any failure. */
async function hindiCard(text: { kicker: string; title: string; footer: string; items?: string[]; layout?: 'card' | 'post' }): Promise<Response | null> {
  const secret = process.env.ORBIT360_EXCHANGE_SECRET;
  if (!secret) return null;
  try {
    const res = await fetch(`${API}/api/orbit/v1/share-card`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', 'x-orbit-secret': secret },
      body: JSON.stringify(text),
      cache: 'no-store',
      signal: AbortSignal.timeout(15_000),
    });
    if (!res.ok || !String(res.headers.get('content-type')).startsWith('image/png')) return null;
    return new Response(await res.arrayBuffer(), { headers: { 'content-type': 'image/png', 'cache-control': CACHE } });
  } catch {
    return null;
  }
}

export const OG_SIZE = { width: 1200, height: 630 };

/** The 1200x630 share card: navy, a saffron orbit, the headline, and the site's name. */
export async function shareImage(opts: { kicker: string; title: string; footer: string; lang: 'en' | 'hi' }): Promise<Response> {
  if (opts.lang === 'hi') {
    const card = await hindiCard(opts);
    if (card) return card;
    // Without the backend the English site card is used: broken Hindi letters would be worse
    const fallback = await shareImage({ kicker: 'Daily current affairs', title: 'Current affairs for UPSC and State PCS, every day, free.', footer: 'orbit360.in', lang: 'en' });
    // Kept briefly, so the Hindi card replaces it once the backend answers again
    fallback.headers.set('cache-control', 'public, max-age=300, s-maxage=300');
    return fallback;
  }
  const fonts = await ogFonts();
  const len = opts.title.length;
  const size = len > 110 ? 46 : len > 80 ? 54 : len > 50 ? 62 : 72;
  const title = len > 160 ? opts.title.slice(0, 157).trimEnd() + '…' : opts.title;
  const family = 'Inter';
  return new ImageResponse(
    (
      <div style={{ width: '100%', height: '100%', display: 'flex', flexDirection: 'column', background: '#0C1E3B', color: '#fff', padding: '64px 72px', position: 'relative', fontFamily: family }}>
        <div style={{ position: 'absolute', right: -170, top: -120, width: 620, height: 300, borderRadius: 9999, border: '10px solid #FBB12E', transform: 'rotate(-22deg)', opacity: 0.85, display: 'flex' }} />
        <div style={{ position: 'absolute', right: 40, top: 40, width: 240, height: 240, borderRadius: 9999, border: '5px solid #3A4A80', display: 'flex' }} />
        <div style={{ display: 'flex', fontSize: 40, fontWeight: 700, letterSpacing: 1 }}>
          <span>orbit</span><span style={{ color: '#FBB12E' }}>360</span><span>.in</span>
        </div>
        <div style={{ display: 'flex', flexDirection: 'column', marginTop: 'auto' }}>
          <div style={{ display: 'flex', color: '#FBB12E', fontSize: 30, fontWeight: 700, marginBottom: 18 }}>{opts.kicker}</div>
          <div style={{ display: 'flex', fontSize: size, fontWeight: 700, lineHeight: 1.15, maxWidth: 1040 }}>{title}</div>
          <div style={{ display: 'flex', marginTop: 34, fontSize: 26, color: '#C9CEDF', fontWeight: 400 }}>{opts.footer}</div>
        </div>
      </div>
    ),
    { ...OG_SIZE, fonts: fonts.length ? fonts : undefined, headers: { 'cache-control': CACHE } },
  );
}

export const POST_SIZE = { width: 1080, height: 1080 };

/** Square image of a day's top stories, for WhatsApp, Telegram and Instagram. */
export async function postImage(opts: { kicker: string; title: string; footer: string; items: string[]; lang: 'en' | 'hi' }): Promise<Response | null> {
  const items = opts.items.slice(0, 5).map(x => (x.length > 110 ? x.slice(0, 107).trimEnd() + '…' : x));
  if (opts.lang === 'hi') return hindiCard({ ...opts, items, layout: 'post' });
  const fonts = await ogFonts();
  return new ImageResponse(
    (
      <div style={{ width: '100%', height: '100%', display: 'flex', flexDirection: 'column', background: '#0C1E3B', color: '#fff', padding: 72, position: 'relative', fontFamily: 'Inter' }}>
        <div style={{ position: 'absolute', right: -200, top: -150, width: 640, height: 300, borderRadius: 9999, border: '10px solid #FBB12E', transform: 'rotate(-22deg)', opacity: 0.8, display: 'flex' }} />
        <div style={{ display: 'flex', fontSize: 44, fontWeight: 700 }}><span>orbit</span><span style={{ color: '#FBB12E' }}>360</span><span>.in</span></div>
        <div style={{ display: 'flex', color: '#FBB12E', fontSize: 32, fontWeight: 700, marginTop: 56 }}>{opts.kicker}</div>
        <div style={{ display: 'flex', fontSize: 60, fontWeight: 700, lineHeight: 1.15, margin: '8px 0 32px' }}>{opts.title}</div>
        <div style={{ display: 'flex', flexDirection: 'column', gap: 22 }}>
          {items.map((x, i) => (
            <div key={i} style={{ display: 'flex', gap: 20, fontSize: 31, lineHeight: 1.3 }}>
              <div style={{ display: 'flex', flex: 'none', width: 52, height: 52, borderRadius: 9999, background: '#FBB12E', color: '#0C1E3B', fontSize: 28, fontWeight: 700, alignItems: 'center', justifyContent: 'center' }}>{i + 1}</div>
              <div style={{ display: 'flex', flex: 1 }}>{x}</div>
            </div>
          ))}
        </div>
        <div style={{ display: 'flex', marginTop: 'auto', fontSize: 27, color: '#C9CEDF', borderTop: '2px solid #24406E', paddingTop: 24 }}>{opts.footer}</div>
      </div>
    ),
    { ...POST_SIZE, fonts: fonts.length ? fonts : undefined, headers: { 'cache-control': CACHE } },
  );
}
