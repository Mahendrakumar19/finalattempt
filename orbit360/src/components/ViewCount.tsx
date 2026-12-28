'use client';

import { useEffect, useState } from 'react';
import { dict, type Lang } from '@/lib/i18n';

// The page itself is cached and the same for everyone, so the read is counted and shown from the browser.
export function ViewCount({ slug, lang }: { slug: string; lang: Lang }) {
  const [views, setViews] = useState<number | null>(null);
  useEffect(() => {
    let off = false;
    fetch(`/api/views/${encodeURIComponent(slug)}`, { method: 'POST' })
      .then(r => (r.ok ? r.json() : null))
      .then(b => { if (!off && typeof b?.data?.views === 'number' && b.data.views > 0) setViews(b.data.views); })
      .catch(() => {});
    return () => { off = true; };
  }, [slug]);
  if (views == null) return null;
  return <> · <span className="views">{dict(lang).views(views)}</span></>;
}
