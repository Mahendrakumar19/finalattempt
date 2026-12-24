import { headers } from 'next/headers';

export const SITE_URL = 'https://finalattemptias.com';

/** Absolute URL for a path on the site, without a trailing slash or query string. */
export function siteUrl(path: string): string {
  const clean = (path || '/').split(/[?#]/)[0].replace(/\/+$/, '') || '';
  const encoded = clean
    .split('/')
    .map(part => encodeURIComponent(decodeURIComponentSafe(part)))
    .join('/');
  return `${SITE_URL}${encoded}`;
}

function decodeURIComponentSafe(s: string): string {
  try { return decodeURIComponent(s); } catch { return s; }
}

/** Path of the page being rendered; the proxy passes it on as `x-pathname`. */
export async function currentPath(): Promise<string> {
  const h = await headers();
  return h.get('x-pathname') || '/';
}

/**
 * Looks something up in the backend for a page's metadata.
 * `missing` is true only when the backend answers 404, so a backend outage never
 * turns real pages into "not found" for search engines.
 */
export async function backendLookup<T = unknown>(path: string): Promise<{ missing: boolean; data: T | null }> {
  const base = (process.env.NEXT_PUBLIC_BACKEND_URL || 'http://127.0.0.1:5000').replace(/\/+$/, '');
  try {
    const res = await fetch(`${base}${path}`, { next: { revalidate: 300 } });
    if (res.status === 404) return { missing: true, data: null };
    if (!res.ok) return { missing: false, data: null };
    const body = await res.json();
    return { missing: false, data: (body && typeof body === 'object' && 'data' in body ? body.data : body) as T };
  } catch {
    return { missing: false, data: null };
  }
}

/** Plain-text summary of HTML or long text, for meta descriptions. */
export function summarise(text: string | null | undefined, max = 158): string {
  const plain = String(text || '').replace(/<[^>]*>/g, ' ').replace(/&nbsp;/g, ' ').replace(/\s+/g, ' ').trim();
  if (plain.length <= max) return plain;
  const cut = plain.slice(0, max - 1);
  return `${cut.slice(0, cut.lastIndexOf(' ') > 80 ? cut.lastIndexOf(' ') : cut.length)}…`;
}

/**
 * Metadata for a section layout (e.g. /test-series) whose pages share a title but must
 * each keep a canonical URL of their own, instead of all pointing at the section page.
 */
export async function sectionMetadata(meta: import('next').Metadata, languages?: Record<string, string>): Promise<import('next').Metadata> {
  const path = await currentPath();
  const url = siteUrl(path);
  const isSectionHome = languages && Object.values(languages).includes(url);
  return {
    ...meta,
    alternates: { canonical: url, ...(isSectionHome ? { languages } : {}) },
    openGraph: meta.openGraph ? { ...meta.openGraph, url } : undefined,
  };
}
