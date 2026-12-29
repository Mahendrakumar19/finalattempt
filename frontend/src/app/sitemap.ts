import { MetadataRoute } from 'next';
import { getAllSections, foldersOf, folderPath, resourcePath } from '@/utils/downloads';
import { testSeriesPath } from '@/utils/testSeriesSlug';

interface SitemapEntity {
  id?: string;
  slug?: string;
  publishDate?: string;
  updatedAt?: string;
  createdAt?: string;
  isPublished?: boolean;
  category?: string;
  articles?: SitemapEntity[];
  stages?: SitemapEntity[];
  testSeries?: SitemapEntity[];
}

// Without this the sitemap is made once at build time and never lists articles published later
export const revalidate = 3600;

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const baseUrl = process.env.NEXT_PUBLIC_SITE_URL || 'https://finalattemptias.com';
  const now = new Date();

  const staticPaths: MetadataRoute.Sitemap = [
    { url: `${baseUrl}`,                              lastModified: now, changeFrequency: 'daily',   priority: 1.0 },
    { url: `${baseUrl}/about`,                        lastModified: now, changeFrequency: 'monthly', priority: 0.7 },
    { url: `${baseUrl}/contact`,                      lastModified: now, changeFrequency: 'monthly', priority: 0.7 },
    { url: `${baseUrl}/courses`,                      lastModified: now, changeFrequency: 'weekly',  priority: 0.9 },
    { url: `${baseUrl}/test-series`,                  lastModified: now, changeFrequency: 'weekly',  priority: 0.8 },
    { url: `${baseUrl}/current-affairs`,              lastModified: now, changeFrequency: 'daily',   priority: 0.95 },
    { url: `${baseUrl}/current-affairs/daily`,        lastModified: now, changeFrequency: 'daily',   priority: 0.95 },
    { url: `${baseUrl}/current-affairs/daily/archive`, lastModified: now, changeFrequency: 'daily',   priority: 0.8 },
    { url: `${baseUrl}/current-affairs/weekly`,       lastModified: now, changeFrequency: 'weekly',  priority: 0.8 },
    { url: `${baseUrl}/current-affairs/monthly`,      lastModified: now, changeFrequency: 'monthly', priority: 0.75 },
    { url: `${baseUrl}/current-affairs/yearly`,       lastModified: now, changeFrequency: 'yearly',  priority: 0.6 },
    { url: `${baseUrl}/current-affairs/documents`,    lastModified: now, changeFrequency: 'weekly',  priority: 0.7 },
    { url: `${baseUrl}/current-affairs/videos`,       lastModified: now, changeFrequency: 'weekly',  priority: 0.7 },
    { url: `${baseUrl}/downloads`,                    lastModified: now, changeFrequency: 'weekly',  priority: 0.8 },
    { url: `${baseUrl}/downloads/pyq`,                lastModified: now, changeFrequency: 'weekly',  priority: 0.85 },
    { url: `${baseUrl}/downloads/ncert`,              lastModified: now, changeFrequency: 'monthly', priority: 0.75 },
    { url: `${baseUrl}/downloads/useful-documents`,    lastModified: now, changeFrequency: 'weekly',  priority: 0.75 },
    { url: `${baseUrl}/downloads/value-added-mains`,  lastModified: now, changeFrequency: 'weekly',  priority: 0.75 },
    { url: `${baseUrl}/downloads/toppers-copies`,     lastModified: now, changeFrequency: 'monthly', priority: 0.7 },
    { url: `${baseUrl}/downloads/fa-publication`,     lastModified: now, changeFrequency: 'monthly', priority: 0.7 },
    { url: `${baseUrl}/blog`,                         lastModified: now, changeFrequency: 'daily',   priority: 0.85 },
    { url: `${baseUrl}/blog-hindi`,                   lastModified: now, changeFrequency: 'daily',   priority: 0.85 },
    { url: `${baseUrl}/pyq`,                          lastModified: now, changeFrequency: 'monthly', priority: 0.7 },
    { url: `${baseUrl}/resources`,                    lastModified: now, changeFrequency: 'weekly',  priority: 0.7 },
    { url: `${baseUrl}/quick-revision-material`,      lastModified: now, changeFrequency: 'weekly',  priority: 0.7 },
    { url: `${baseUrl}/daily-quiz`,                   lastModified: now, changeFrequency: 'daily',   priority: 0.8 },
    { url: `${baseUrl}/practice`,                     lastModified: now, changeFrequency: 'daily',   priority: 0.8 },
    { url: `${baseUrl}/pyq-samagra`,                  lastModified: now, changeFrequency: 'daily',   priority: 0.8 },
    { url: `${baseUrl}/syllabus-strategy`,            lastModified: now, changeFrequency: 'monthly', priority: 0.75 },
    { url: `${baseUrl}/syllabus-strategy-hindi`,      lastModified: now, changeFrequency: 'monthly', priority: 0.75 },
    { url: `${baseUrl}/syllabus-strategy/uppsc-pyq-analysis`, lastModified: now, changeFrequency: 'monthly', priority: 0.85 },
    { url: `${baseUrl}/privacy-policy`,               lastModified: now, changeFrequency: 'yearly',  priority: 0.3 },
    { url: `${baseUrl}/terms`,                        lastModified: now, changeFrequency: 'yearly',  priority: 0.3 },
    { url: `${baseUrl}/refund-policy`,                lastModified: now, changeFrequency: 'yearly',  priority: 0.3 },
    { url: `${baseUrl}/disclaimer`,                   lastModified: now, changeFrequency: 'yearly',  priority: 0.3 },
  ];

  const dynamicPaths: MetadataRoute.Sitemap = [];

  // When building, use the local backend directly or skip hanging fetches with a 3-second timeout
  const apiBase = process.env.NEXT_PUBLIC_BACKEND_URL || 'http://localhost:5000';

  const safeFetch = async (endpoint: string) => {
    try {
      const res = await fetch(`${apiBase}${endpoint}`, {
        signal: AbortSignal.timeout(3000)
      });
      return res;
    } catch {
      return null;
    }
  };

  try {
    // PYQ Samagra: a page for every exam and every exam year that has questions
    const samagraRes = await safeFetch('/api/practice/samagra/overview');
    if (samagraRes && samagraRes.ok) {
      const ov = (await samagraRes.json())?.data;
      for (const e of Array.isArray(ov?.exams) ? ov.exams : []) {
        if (e?.count > 0) dynamicPaths.push({ url: `${baseUrl}/pyq-samagra/${String(e.code).toLowerCase()}`, lastModified: now, changeFrequency: 'weekly', priority: 0.8 });
      }
      for (const p of Array.isArray(ov?.papers) ? ov.papers : []) {
        dynamicPaths.push({ url: `${baseUrl}/pyq-samagra/${String(p.exam).toLowerCase()}/${p.year}`, lastModified: now, changeFrequency: 'monthly', priority: 0.75 });
      }
    }
  } catch {
    // Silent fallback
  }

  try {
    // Dynamic blog posts
    const blogsRes = await safeFetch('/api/blogs');
    if (blogsRes && blogsRes.ok) {
      const blogs = await blogsRes.json();
      if (Array.isArray(blogs)) {
        blogs.forEach((b: SitemapEntity) => {
          dynamicPaths.push({
            url: `${baseUrl}/blog/${encodeURIComponent(String(b.slug || b.id))}`,
            lastModified: new Date(b.publishDate || b.updatedAt || now),
            changeFrequency: 'weekly',
            priority: 0.8,
          });
        });
      }
    }
  } catch {
    // Silent fallback
  }

  try {
    // Dynamic current affairs articles
    const caRes = await safeFetch('/api/dynamic-current-affairs/editions?lite=1');
    if (caRes && caRes.ok) {
      const caData = await caRes.json();
      const editions = Array.isArray(caData) ? caData : (caData?.data || []);
      if (Array.isArray(editions)) {
        editions.forEach((ed: SitemapEntity) => {
          // Edition date page
          if (ed.publishDate) {
            dynamicPaths.push({
              url: `${baseUrl}/current-affairs/daily/${ed.publishDate}`,
              lastModified: new Date(ed.updatedAt || ed.publishDate || now),
              changeFrequency: 'daily',
              priority: 0.9,
            });
          }
          // Individual article pages
          if (Array.isArray(ed.articles)) {
            ed.articles.forEach((art: SitemapEntity) => {
              if (art.slug && ed.publishDate) {
                const category = encodeURIComponent((art.category || 'general').toLowerCase().replace(/\s+/g, '-'));
                dynamicPaths.push({
                  url: `${baseUrl}/current-affairs/daily/${ed.publishDate}/${category}/${encodeURIComponent(art.slug)}`,
                  lastModified: new Date(art.updatedAt || art.createdAt || now),
                  changeFrequency: 'monthly',
                  priority: 0.85,
                });
              }
            });
          }
        });
      }
    }
  } catch {
    // Silent fallback
  }

  try {
    // Dynamic courses mapping
    const coursesRes = await safeFetch('/api/lms/courses');
    if (coursesRes && coursesRes.ok) {
      const coursesData = await coursesRes.json();
      const courses = Array.isArray(coursesData) ? coursesData : (coursesData?.data || []);
      if (Array.isArray(courses)) {
        courses.forEach((c: SitemapEntity) => {
          if (c.isPublished !== false) {
            dynamicPaths.push({
              url: `${baseUrl}/courses/${encodeURIComponent(String(c.slug || c.id))}`,
              lastModified: new Date(c.updatedAt || c.createdAt || now),
              changeFrequency: 'weekly',
              priority: 0.9,
            });
          }
        });
      }
    }
  } catch {
    // Silent fallback
  }

  try {
    // Dynamic test series mapping (exams, stages, programs)
    const testSeriesRes = await safeFetch('/api/test-series/hierarchy');
    if (testSeriesRes && testSeriesRes.ok) {
      const resJson = await testSeriesRes.json();
      const exams = Array.isArray(resJson) ? resJson : (resJson?.data || []);
      if (Array.isArray(exams)) {
        exams.forEach((ex: SitemapEntity) => {
          if (ex.slug) {
            dynamicPaths.push({
              url: `${baseUrl}/test-series/${encodeURIComponent(ex.slug.toLowerCase())}`,
              lastModified: now,
              changeFrequency: 'weekly',
              priority: 0.85,
            });
          }
          if (Array.isArray(ex.stages)) {
            ex.stages.forEach((stg: SitemapEntity) => {
              if (ex.slug && stg.slug) {
                dynamicPaths.push({
                  url: `${baseUrl}/test-series/${encodeURIComponent(ex.slug.toLowerCase())}/${encodeURIComponent(stg.slug)}`,
                  lastModified: now,
                  changeFrequency: 'weekly',
                  priority: 0.8,
                });
              }
            });
          }
          if (Array.isArray(ex.testSeries)) {
            ex.testSeries.forEach((series: SitemapEntity) => {
              if (series.slug) {
                dynamicPaths.push({
                  url: `${baseUrl}${testSeriesPath(series.slug)}`,
                  lastModified: new Date(series.updatedAt || series.createdAt || now),
                  changeFrequency: 'weekly',
                  priority: 0.9,
                });
              }
            });
          }
        });
      }
    }
  } catch {
    // Silent fallback
  }

  try {
    // Dynamic custom pages and location SEO landing pages (/p/[slug])
    const customPagesRes = await safeFetch('/api/custom-pages?publishedOnly=true');
    if (customPagesRes && customPagesRes.ok) {
      const pageData = await customPagesRes.json();
      const pages = Array.isArray(pageData) ? pageData : (pageData?.data || []);
      if (Array.isArray(pages)) {
        pages.forEach((p: SitemapEntity) => {
          if (p.slug) {
            dynamicPaths.push({
              // Download pages are saved as "downloads/<name>" and have their own address
              url: p.slug.startsWith('downloads/') ? `${baseUrl}/${p.slug}` : `${baseUrl}/p/${p.slug}`,
              lastModified: new Date(p.updatedAt || p.createdAt || now),
              changeFrequency: 'weekly',
              priority: 0.85,
            });
          }
        });
      }
    }
  } catch {
    // Silent fallback
  }

  try {
    // Every downloadable file and folder has a page of its own
    for (const section of await getAllSections()) {
      for (const folder of foldersOf(section)) {
        dynamicPaths.push({ url: `${baseUrl}${folderPath(section.key, folder.slug)}`, lastModified: now, changeFrequency: 'weekly', priority: 0.7 });
      }
      for (const resource of section.resources) {
        dynamicPaths.push({
          url: `${baseUrl}${resourcePath(section.key, resource.slug)}`,
          lastModified: resource.updatedAt ? new Date(resource.updatedAt) : now,
          changeFrequency: 'monthly',
          priority: 0.7,
        });
      }
    }
  } catch {
    // Silent fallback
  }

  // Some download pages are in both lists
  const listed = new Set<string>();
  return [...staticPaths, ...dynamicPaths].filter(({ url }) => !listed.has(url) && listed.add(url));
}
