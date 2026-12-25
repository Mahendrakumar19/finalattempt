import type { CustomPage, DownloadItem } from '@/services/db';
import { slugFromText, withItemSlugs } from '@/utils/slug';

export const SITE_URL = 'https://finalattemptias.com';
const BACKEND_URL = process.env.NEXT_PUBLIC_BACKEND_URL || 'http://localhost:5000';

/** A file on the site with a page of its own, whichever section it was uploaded to */
export interface Resource {
  slug: string;
  title: string;
  description?: string;
  /** The file itself, missing while it has not been uploaded */
  fileUrl?: string;
  thumbnailUrl?: string;
  language?: string;
  folder?: { name: string; slug: string };
  /** Short facts shown under the title, such as "Class 6" or "2026 • Mains" */
  facts: string[];
  /** Further files of the same item, such as an answer key or a free sample */
  extraFiles: { label: string; url: string }[];
  price?: number;
  discountedPrice?: number;
  buyUrl?: string;
  updatedAt?: string;
}

export interface Section {
  /** The part of the address after /downloads/ */
  key: string;
  name: string;
  description?: string;
  resources: Resource[];
}

/** Downloads sections whose files are uploaded through the admin's downloads pages */
const PAGE_SECTIONS: Record<string, string> = {
  'useful-documents': 'Useful Documents',
  'rapid-revision': 'Rapid Revision Material',
  'quick-revision-material': 'Quick Revision Material',
  'fa-publication': 'Final Attempt Publication',
  'toppers-copies': "Toppers' Answer Copies",
  'value-added-mains': 'Value Added Mains Material',
};

export const sectionPath = (key: string) => `/downloads/${key}`;
export const resourcePath = (key: string, slug: string) => `/downloads/${key}/${encodeURIComponent(slug)}`;
export const folderPath = (key: string, slug: string) => `/downloads/${key}/folder/${encodeURIComponent(slug)}`;

export function fileUrl(path?: string | null): string | undefined {
  if (!path) return undefined;
  if (/^(https?:|data:)/.test(path)) return path;
  if (path.startsWith('/api/')) return `${BACKEND_URL}${path}`;
  return `${BACKEND_URL}/${path.replace(/^\//, '')}`;
}

async function getJson<T>(path: string): Promise<T | null> {
  try {
    const res = await fetch(`${BACKEND_URL}${path}`, { next: { revalidate: 300 }, signal: AbortSignal.timeout(8000) });
    if (!res.ok) return null;
    return (await res.json()) as T;
  } catch {
    return null;
  }
}

/** Rows left by an old sample seed point at /sample-resources/*.pdf, files that were never uploaded */
export function isPlaceholderDownload(item: Pick<DownloadItem, 'url'> | null | undefined): boolean {
  return /(^|\/)sample-resources\//i.test(String(item?.url || ''));
}

/** The admin's downloads page for a section, with every file's slug */
export async function getDownloadsPage(key: string): Promise<CustomPage | null> {
  const res = await getJson<{ success: boolean; data?: CustomPage }>(`/api/custom-pages/downloads/${encodeURIComponent(key)}`);
  const page = res?.success ? res.data : null;
  if (!page || page.isPublished === false) return null;
  return { ...page, downloadItems: withItemSlugs((page.downloadItems || []).filter(item => !isPlaceholderDownload(item))) };
}

function folderOf(name?: string | null) {
  const clean = (name || '').trim();
  const slug = slugFromText(clean);
  return clean && slug ? { name: clean, slug } : undefined;
}

function fromDownloadItem(item: DownloadItem): Resource {
  return {
    slug: item.slug!,
    title: item.title,
    description: item.description,
    fileUrl: fileUrl(item.url),
    thumbnailUrl: fileUrl(item.thumbnailUrl),
    language: item.language,
    folder: folderOf(item.type || item.examCategory),
    facts: [item.editionYear, item.size].filter((fact): fact is string => Boolean(fact)),
    extraFiles: item.samplePdfUrl ? [{ label: 'Free sample', url: fileUrl(item.samplePdfUrl)! }] : [],
    price: item.price,
    discountedPrice: item.discountedPrice,
    buyUrl: item.buyUrl,
  };
}

interface Media { storagePath?: string; url?: string; thumbnailPath?: string }
interface NcertBook {
  id: string; title?: string; bookName?: string; subject?: string; classLevel?: number | string; language?: string;
  description?: string | null; createdAt?: string; updatedAt?: string; fileMedia?: Media | null; isPublished?: boolean;
}
interface PyqPaper {
  id: string; paperName?: string; year?: number; stage?: string; description?: string; createdAt?: string; updatedAt?: string;
  isPublished?: boolean; exam?: { name?: string } | null;
  questionPaper?: Media | null; answerKey?: Media | null; solution?: Media | null;
}

const mediaUrl = (media?: Media | null) => fileUrl(media?.storagePath || media?.url);
const titleCase = (text?: string) => (text || '').toLowerCase().replace(/\b\w/g, c => c.toUpperCase());

/** Slugs from titles, numbered by age so that a new upload never takes the address of an older one */
function slugsByAge<T extends { id: string; createdAt?: string }>(list: T[], title: (item: T) => string): Map<string, string> {
  const oldestFirst = [...list].sort((a, b) => String(a.createdAt || '').localeCompare(String(b.createdAt || '')) || a.id.localeCompare(b.id));
  const withSlugs = withItemSlugs(oldestFirst.map(item => ({ id: item.id, title: title(item), slug: undefined as string | undefined })));
  return new Map(withSlugs.map(item => [item.id, item.slug!]));
}

async function ncertSection(): Promise<Section> {
  const res = await getJson<{ data?: NcertBook[] }>('/api/ncert-books?limit=1000');
  const books = (res?.data || []).filter(b => b.isPublished !== false);
  const slugs = slugsByAge(books, b => b.title || b.bookName || '');
  return {
    key: 'ncert',
    name: 'NCERT Books',
    description: 'Free NCERT textbooks for UPSC, BPSC and State PCS preparation, by subject and class, in English and Hindi.',
    resources: books.map(b => ({
      slug: slugs.get(b.id)!,
      title: b.title || b.bookName || 'NCERT Book',
      description: b.description || undefined,
      fileUrl: mediaUrl(b.fileMedia),
      thumbnailUrl: fileUrl(b.fileMedia?.thumbnailPath),
      language: b.language,
      folder: folderOf(b.subject),
      facts: [b.classLevel ? `Class ${b.classLevel}` : ''].filter(Boolean),
      extraFiles: [],
      updatedAt: b.updatedAt,
    })),
  };
}

async function pyqSection(): Promise<Section> {
  const res = await getJson<{ data?: PyqPaper[] }>('/api/pyqs?limit=1000');
  const papers = (res?.data || []).filter(p => p.isPublished !== false);
  const slugs = slugsByAge(papers, p => p.paperName || '');
  return {
    key: 'pyq',
    name: 'Previous Year Question Papers',
    description: 'Previous year question papers of BPSC, UPPSC and other State PCS exams, with answer keys and solutions where available.',
    resources: papers.map(p => ({
      slug: slugs.get(p.id)!,
      title: p.paperName || 'Question Paper',
      description: p.description || undefined,
      fileUrl: mediaUrl(p.questionPaper),
      folder: folderOf(p.exam?.name),
      facts: [[p.year, titleCase(p.stage)].filter(Boolean).join(' • ')].filter(Boolean),
      extraFiles: [
        ...(mediaUrl(p.answerKey) ? [{ label: 'Answer key', url: mediaUrl(p.answerKey)! }] : []),
        ...(mediaUrl(p.solution) ? [{ label: 'Solution', url: mediaUrl(p.solution)! }] : []),
      ],
      updatedAt: p.updatedAt,
    })),
  };
}

/** Every file of a downloads section, or null when there is no such section */
export async function getSection(key: string): Promise<Section | null> {
  if (key === 'ncert') return ncertSection();
  if (key === 'pyq') return pyqSection();
  const page = await getDownloadsPage(key);
  if (!page) return PAGE_SECTIONS[key] ? { key, name: PAGE_SECTIONS[key], resources: [] } : null;
  return {
    key,
    name: page.title || PAGE_SECTIONS[key] || key,
    description: page.metaDescription || undefined,
    resources: (page.downloadItems || []).filter(item => item.slug && item.title).map(fromDownloadItem),
  };
}

/** The folders of a section, each with its files, in the order they first appear */
export function foldersOf(section: Section) {
  const folders = new Map<string, { name: string; slug: string; resources: Resource[] }>();
  for (const resource of section.resources) {
    if (!resource.folder) continue;
    const folder = folders.get(resource.folder.slug) || { ...resource.folder, resources: [] };
    folder.resources.push(resource);
    folders.set(folder.slug, folder);
  }
  return [...folders.values()];
}

/** Every section with files, for the sitemap */
export async function getAllSections(): Promise<Section[]> {
  const pages = await getJson<{ data?: CustomPage[] }>('/api/custom-pages?publishedOnly=true');
  const keys = new Set([
    ...Object.keys(PAGE_SECTIONS),
    ...(pages?.data || []).map(p => p.slug).filter(s => s?.startsWith('downloads/')).map(s => s.slice('downloads/'.length)),
    'ncert',
    'pyq',
  ]);
  const sections = await Promise.all([...keys].filter(k => k && !k.includes('/')).map(getSection));
  return sections.filter((s): s is Section => Boolean(s && s.resources.length));
}
