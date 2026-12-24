import 'server-only';

// English share images are drawn by next/og (satori), which needs TTF or OTF font data, not woff2.
// Satori cannot join Devanagari letters, so Hindi cards come from the backend (see ShareImage).
// Google Fonts sends TTF to clients that do not say they are a browser. Fonts are fetched once per server.
type Font = { name: string; data: ArrayBuffer; weight: 400 | 700; style: 'normal' };
const cache = new Map<string, Promise<ArrayBuffer | null>>();

function load(family: string, weight: number): Promise<ArrayBuffer | null> {
  const key = `${family}:${weight}`;
  if (!cache.has(key)) {
    const job = (async () => {
      const css = await fetch(`https://fonts.googleapis.com/css2?family=${encodeURIComponent(family)}:wght@${weight}`, { cache: 'force-cache' }).then(r => (r.ok ? r.text() : ''));
      const url = /src:\s*url\(([^)]+)\)\s*format\('(?:truetype|opentype)'\)/.exec(css)?.[1];
      if (!url) return null;
      const res = await fetch(url, { cache: 'force-cache' });
      return res.ok ? await res.arrayBuffer() : null;
    })().catch(() => null);
    cache.set(key, job);
    // A failed load is tried again on a later image
    job.then(v => { if (!v) cache.delete(key); });
  }
  return cache.get(key)!;
}

export async function ogFonts(): Promise<Font[]> {
  const list: [string, string, 400 | 700][] = [
    ['Inter', 'Inter', 700], ['Inter', 'Inter', 400],
  ];
  const data = await Promise.all(list.map(([family, , w]) => load(family, w)));
  return list.flatMap(([, name, weight], i) => (data[i] ? [{ name, data: data[i]!, weight, style: 'normal' as const }] : []));
}
