import { SITE_URL } from '@/lib/api';
import { dict, type Lang } from '@/lib/i18n';

/** Structured data for search engines. `<` is escaped so text from articles cannot end the script tag. */
export function JsonLd({ data }: { data: object }) {
  return <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(data).replace(/</g, '\\u003c') }} />;
}

export const ORG = {
  '@type': 'Organization',
  '@id': `${SITE_URL}/#org`,
  name: 'Orbit360',
  url: SITE_URL,
  logo: { '@type': 'ImageObject', url: `${SITE_URL}/logo-badge.webp` },
  parentOrganization: { '@type': 'Organization', name: 'Final Attempt', url: 'https://finalattemptias.com' },
};

export function siteJsonLd(lang: Lang) {
  const t = dict(lang);
  const home = lang === 'hi' ? `${SITE_URL}/hi` : SITE_URL;
  return {
    '@context': 'https://schema.org',
    '@graph': [
      ORG,
      {
        '@type': 'WebSite',
        '@id': `${home}/#site`,
        url: home,
        name: t.siteName,
        description: t.tagline,
        inLanguage: lang,
        publisher: { '@id': `${SITE_URL}/#org` },
        potentialAction: {
          '@type': 'SearchAction',
          target: { '@type': 'EntryPoint', urlTemplate: `${home}/search?q={search_term_string}` },
          'query-input': 'required name=search_term_string',
        },
      },
    ],
  };
}

/** Breadcrumb trail; each step is [name, path]. */
export function breadcrumbs(lang: Lang, steps: [string, string][]) {
  const t = dict(lang);
  const home: [string, string] = [t.nav.home, lang === 'hi' ? '/hi' : '/'];
  return {
    '@context': 'https://schema.org',
    '@type': 'BreadcrumbList',
    itemListElement: [home, ...steps].map(([name, path], i) => ({
      '@type': 'ListItem', position: i + 1, name, item: `${SITE_URL}${path === '/' ? '' : path}`,
    })),
  };
}
