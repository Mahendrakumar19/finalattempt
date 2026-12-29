// The home page. The hero banners set in admin are read here on the server, so the first HTML already holds
// the right banner for phones and for wider screens: it starts loading at once and nothing jumps when it arrives.

import HomeClient, { type InitialHero } from './HomeClient';

const BACKEND = (process.env.BACKEND_PROXY_TARGET || process.env.NEXT_PUBLIC_BACKEND_URL || 'http://127.0.0.1:5000').replace(/\/$/, '');

async function heroFromSettings(): Promise<InitialHero | undefined> {
  try {
    const res = await fetch(`${BACKEND}/api/settings`, { next: { revalidate: 300 }, signal: AbortSignal.timeout(2500) });
    if (!res.ok) return undefined;
    const body = await res.json();
    const s = body && typeof body === 'object' && 'data' in body && body.data ? body.data : body;
    if (!s || typeof s !== 'object') return undefined;
    return {
      heroImageUrl: typeof s.heroImageUrl === 'string' ? s.heroImageUrl : '',
      heroMobileImageUrl: typeof s.heroMobileImageUrl === 'string' ? s.heroMobileImageUrl : '',
    };
  } catch {
    return undefined; // the page still loads them in the browser, as before
  }
}

export default async function Page() {
  return <HomeClient initialHero={await heroFromSettings()} />;
}
