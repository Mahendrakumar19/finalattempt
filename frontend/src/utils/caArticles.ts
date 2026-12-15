const CATEGORY_ORDER = ['BIHAR', 'UP', 'ARUNACHAL', 'NATIONAL', 'INTERNATIONAL', 'EDITORIAL', 'PLACES_IN_NEWS'];
const CATEGORY_LABELS: Record<string, { en: string; hi: string }> = {
  BIHAR: { en: 'Bihar Special', hi: 'बिहार विशेष' },
  UP: { en: 'Uttar Pradesh Special', hi: 'उत्तर प्रदेश विशेष' },
  ARUNACHAL: { en: 'Arunachal Special', hi: 'अरुणाचल विशेष' },
  NATIONAL: { en: 'National', hi: 'राष्ट्रीय' },
  INTERNATIONAL: { en: 'International', hi: 'अंतर्राष्ट्रीय' },
  EDITORIAL: { en: 'Editorial Analysis', hi: 'संपादकीय विश्लेषण' },
  PLACES_IN_NEWS: { en: 'Places in News', hi: 'चर्चित स्थान' },
};

export function categoryLabel(category: string, lang: 'en' | 'hi' = 'en'): string {
  const known = CATEGORY_LABELS[category];
  if (known) return known[lang];
  return category.toLowerCase().replace(/[_-]+/g, ' ').replace(/(^|\s)\S/g, c => c.toUpperCase());
}

/** Group articles by every category they actually have, so none is left out of a page or its PDF. */
export function groupByCategory<T extends { category?: string }>(articles: T[]): Array<{ category: string; articles: T[] }> {
  const groups = new Map<string, T[]>();
  for (const art of articles) {
    const category = String(art.category || 'OTHER').toUpperCase();
    groups.set(category, [...(groups.get(category) || []), art]);
  }
  const rank = (c: string) => (CATEGORY_ORDER.includes(c) ? CATEGORY_ORDER.indexOf(c) : CATEGORY_ORDER.length);
  return Array.from(groups, ([category, list]) => ({ category, articles: list }))
    .sort((a, b) => rank(a.category) - rank(b.category) || a.category.localeCompare(b.category));
}

/** Link to an article's own page. */
export function articlePath(art: { publishedDate: string; category?: string; slug: string }): string {
  const category = String(art.category || 'general').toLowerCase().replace(/\s+/g, '-');
  return `/current-affairs/daily/${art.publishedDate}/${encodeURIComponent(category)}/${encodeURIComponent(art.slug)}`;
}
