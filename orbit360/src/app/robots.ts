import type { MetadataRoute } from 'next';
import { SITE_URL } from '@/lib/api';
import { IS_LIVE } from '@/lib/seo';

// Built once per deploy. Any copy that is not orbit360.in itself (staging, previews) is kept out of search.
export default function robots(): MetadataRoute.Robots {
  if (!IS_LIVE) return { rules: { userAgent: '*', disallow: '/' } };
  return {
    rules: {
      userAgent: '*',
      allow: '/',
      disallow: ['/api/', '/search', '/hi/search', '/saved', '/hi/saved', '/signin-error', '/hi/signin-error'],
    },
    sitemap: `${SITE_URL}/sitemap.xml`,
    host: SITE_URL,
  };
}
