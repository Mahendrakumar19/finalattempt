import { shortSeriesSlug } from '@/utils/slug';

/** Slug for a new test series: exam and stage come first, unless the title already says them. */
export function testSeriesSlug(exam: string | undefined, stage: string | undefined, title: string | undefined): string {
  return shortSeriesSlug([exam, stage, title]
    .map(part => (part || '').toLowerCase().replace(/[^a-z0-9]+/g, '-'))
    .join('-'));
}

/** Link to a test series page, from its saved slug or id. */
export function testSeriesPath(slugOrId: string): string {
  return `/test-series/program/${encodeURIComponent(shortSeriesSlug(slugOrId))}`;
}
