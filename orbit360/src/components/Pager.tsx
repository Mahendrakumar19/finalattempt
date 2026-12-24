import Link from 'next/link';
import { dict, href, type Exam, type Lang } from '@/lib/i18n';

/** Newer/older links; `query` keeps other parameters (such as a search term) on every page. */
export function Pager({ lang, path, page, total, limit, exam, query = {} }: {
  lang: Lang; path: string; page: number; total: number; limit: number; exam?: Exam; query?: Record<string, string>;
}) {
  const t = dict(lang);
  const pages = Math.max(1, Math.ceil(total / limit));
  if (pages <= 1) return null;
  const at = (p: number) => {
    const qs = new URLSearchParams({ ...query, ...(exam ? { exam } : {}), ...(p > 1 ? { page: String(p) } : {}) }).toString();
    return href(lang, path) + (qs ? `?${qs}` : '');
  };
  return (
    <nav className="pager" aria-label={t.page(page, pages)}>
      {page > 1 ? <Link className="btn ghost" rel="prev" href={at(page - 1)}>← {t.newer}</Link> : <span />}
      <span className="meta">{t.page(page, pages)}</span>
      {page < pages ? <Link className="btn ghost" rel="next" href={at(page + 1)}>{t.older} →</Link> : <span />}
    </nav>
  );
}

export const pageParam = (v: unknown) => Math.min(500, Math.max(1, parseInt(String(Array.isArray(v) ? v[0] : v ?? ''), 10) || 1));
