import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { ChevronRight, Download, FileText, Folder, ShoppingCart } from 'lucide-react';
import {
  SITE_URL, Section, Resource, getSection, foldersOf, sectionPath, resourcePath, folderPath,
} from '@/utils/downloads';

const isPdf = (url?: string) => Boolean(url && /\.pdf($|[?#])/i.test(url));
const plain = (text?: string) => (text || '').replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' ').trim();
const clip = (text: string, max = 155) => (text.length > max ? `${text.slice(0, max - 1).replace(/\s+\S*$/, '')}…` : text);
const button = 'inline-flex items-center justify-center gap-2 px-5 py-3 rounded-xl text-sm font-extrabold transition-colors';

function Breadcrumbs({ items }: { items: { name: string; href?: string }[] }) {
  return (
    <nav aria-label="Breadcrumb" className="text-xs font-semibold text-slate-500">
      <ol className="flex flex-wrap items-center gap-1">
        {items.map((item, i) => (
          <li key={i} className="flex items-center gap-1 min-w-0">
            {i > 0 && <ChevronRight className="w-3.5 h-3.5 shrink-0" />}
            {item.href ? <Link href={item.href} className="hover:text-amber-600 break-words">{item.name}</Link> : <span className="text-[var(--text-color)] break-words">{item.name}</span>}
          </li>
        ))}
      </ol>
    </nav>
  );
}

function breadcrumbJson(items: { name: string; href?: string }[]) {
  return {
    '@type': 'BreadcrumbList',
    itemListElement: items.map((item, i) => ({ '@type': 'ListItem', position: i + 1, name: item.name, ...(item.href ? { item: `${SITE_URL}${item.href}` } : {}) })),
  };
}

function JsonLd({ data }: { data: object }) {
  return <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify({ '@context': 'https://schema.org', ...data }).replace(/</g, '\\u003c') }} />;
}

function ResourceList({ sectionKey, resources }: { sectionKey: string; resources: Resource[] }) {
  return (
    <ul className="grid grid-cols-1 sm:grid-cols-2 gap-3">
      {resources.map(r => (
        <li key={r.slug}>
          <Link href={resourcePath(sectionKey, r.slug)} className="h-full p-4 flex items-start gap-3 rounded-2xl border border-[var(--card-border)] bg-[var(--card-bg)] hover:border-amber-500/50 transition-colors">
            <FileText className="w-5 h-5 text-amber-500 shrink-0 mt-0.5" />
            <span className="min-w-0">
              <span className="block text-sm font-bold text-[var(--text-color)] break-words">{r.title}</span>
              {[r.language, ...r.facts].filter(Boolean).length > 0 && (
                <span className="block text-xs text-slate-500 mt-0.5">{[r.language, ...r.facts].filter(Boolean).join(' • ')}</span>
              )}
            </span>
          </Link>
        </li>
      ))}
    </ul>
  );
}

function FolderLinks({ section, current }: { section: Section; current?: string }) {
  const folders = foldersOf(section);
  if (folders.length < 2 && !current) return null;
  return (
    <div className="flex flex-wrap gap-2">
      {folders.map(f => (
        <Link
          key={f.slug}
          href={folderPath(section.key, f.slug)}
          aria-current={f.slug === current ? 'page' : undefined}
          className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border text-xs font-bold transition-colors ${
            f.slug === current ? 'bg-amber-500 border-amber-500 text-slate-950' : 'bg-[var(--card-bg)] border-[var(--card-border)] text-[var(--text-color)] hover:border-amber-500/50'
          }`}
        >
          <Folder className="w-3.5 h-3.5" /> {f.name} <span className="opacity-60">({f.resources.length})</span>
        </Link>
      ))}
    </div>
  );
}

/* ── A file's own page ───────────────────────────────────────────────────── */

async function findResource(sectionKey: string, slug: string) {
  const section = await getSection(sectionKey);
  const resource = section?.resources.find(r => r.slug === decodeURIComponent(slug));
  return section && resource ? { section, resource } : null;
}

export async function resourceMetadata(sectionKey: string, slug: string): Promise<Metadata> {
  const found = await findResource(sectionKey, slug);
  if (!found) return { title: 'File not found', robots: { index: false } };
  const { section, resource } = found;
  const url = `${SITE_URL}${resourcePath(sectionKey, resource.slug)}`;
  const description = clip(plain(resource.description) || `${resource.title}: free PDF from ${section.name} by Final Attempt, for BPSC, UPPSC and State PCS preparation.`);
  const title = `${resource.title} PDF — ${section.name}`;
  return {
    title,
    description,
    alternates: { canonical: url },
    openGraph: { title, description, url, type: 'article', siteName: 'Final Attempt', ...(resource.thumbnailUrl ? { images: [{ url: resource.thumbnailUrl, alt: resource.title }] } : {}) },
  };
}

export async function ResourcePage({ sectionKey, slug }: { sectionKey: string; slug: string }) {
  const found = await findResource(sectionKey, slug);
  if (!found) notFound();
  const { section, resource } = found;
  const crumbs = [
    { name: 'Downloads', href: '/downloads' },
    { name: section.name, href: sectionPath(section.key) },
    ...(resource.folder ? [{ name: resource.folder.name, href: folderPath(section.key, resource.folder.slug) }] : []),
    { name: resource.title },
  ];
  const related = section.resources.filter(r => r.slug !== resource.slug && r.folder?.slug === resource.folder?.slug).slice(0, 8);
  const forSale = Boolean(resource.buyUrl && (resource.discountedPrice || resource.price));
  const description = plain(resource.description);

  return (
    <main className="min-h-screen bg-[var(--bg-color)] font-body">
      <JsonLd data={{
        '@graph': [
          {
            '@type': forSale ? 'Book' : 'DigitalDocument',
            name: resource.title,
            ...(description ? { description } : {}),
            url: `${SITE_URL}${resourcePath(section.key, resource.slug)}`,
            ...(resource.language ? { inLanguage: resource.language } : {}),
            ...(isPdf(resource.fileUrl) ? { encodingFormat: 'application/pdf' } : {}),
            ...(resource.thumbnailUrl ? { image: resource.thumbnailUrl } : {}),
            isPartOf: { '@type': 'CollectionPage', name: section.name, url: `${SITE_URL}${sectionPath(section.key)}` },
            publisher: { '@type': 'Organization', name: 'Final Attempt', url: SITE_URL },
          },
          breadcrumbJson(crumbs),
        ],
      }} />
      <div className="max-w-5xl mx-auto px-4 sm:px-6 lg:px-8 py-8 space-y-6">
        <Breadcrumbs items={crumbs} />

        <article className="p-5 sm:p-8 rounded-3xl border border-[var(--card-border)] bg-[var(--card-bg)] space-y-5">
          <div className="flex flex-col sm:flex-row gap-5">
            {resource.thumbnailUrl && (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={resource.thumbnailUrl} alt={resource.title} className="w-32 h-44 object-cover rounded-xl border border-[var(--card-border)] shrink-0" />
            )}
            <div className="min-w-0 space-y-3">
              <h1 className="text-2xl sm:text-3xl font-heading font-black text-[var(--text-color)] leading-tight break-words">{resource.title}</h1>
              <div className="flex flex-wrap gap-2 text-xs font-bold">
                {resource.folder && (
                  <Link href={folderPath(section.key, resource.folder.slug)} className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-amber-500/10 text-amber-700 dark:text-amber-400 hover:bg-amber-500/20">
                    <Folder className="w-3.5 h-3.5" /> {resource.folder.name}
                  </Link>
                )}
                {[resource.language, ...resource.facts].filter(Boolean).map(fact => (
                  <span key={fact} className="px-2.5 py-1 rounded-lg bg-slate-500/10 text-slate-600 dark:text-slate-300">{fact}</span>
                ))}
              </div>
              {description && <p className="text-sm text-slate-600 dark:text-slate-300 leading-relaxed whitespace-pre-line">{description}</p>}
              {forSale && (
                <p className="text-lg font-black text-[var(--text-color)]">
                  ₹{resource.discountedPrice || resource.price}
                  {resource.discountedPrice && resource.price && resource.price > resource.discountedPrice && (
                    <span className="ml-2 text-sm font-semibold text-slate-400 line-through">₹{resource.price}</span>
                  )}
                </p>
              )}
            </div>
          </div>

          <div className="flex flex-col sm:flex-row flex-wrap gap-3">
            {forSale && (
              <a href={resource.buyUrl} target="_blank" rel="noopener noreferrer" className={`${button} bg-amber-500 hover:bg-amber-600 text-slate-950`}>
                <ShoppingCart className="w-4 h-4" /> Buy now
              </a>
            )}
            {resource.fileUrl && !forSale && (
              <a href={resource.fileUrl} target="_blank" rel="noopener noreferrer" className={`${button} bg-amber-500 hover:bg-amber-600 text-slate-950`}>
                <Download className="w-4 h-4" /> {isPdf(resource.fileUrl) ? 'Open / Download PDF' : 'Open file'}
              </a>
            )}
            {resource.extraFiles.map(file => (
              <a key={file.url} href={file.url} target="_blank" rel="noopener noreferrer" className={`${button} border border-[var(--card-border)] text-[var(--text-color)] hover:border-amber-500/50`}>
                <FileText className="w-4 h-4" /> {file.label}
              </a>
            ))}
            {!resource.fileUrl && !forSale && <p className="text-sm font-semibold text-slate-500">This file will be available soon.</p>}
          </div>

          {resource.fileUrl && !forSale && isPdf(resource.fileUrl) && (
            <iframe src={resource.fileUrl} title={resource.title} loading="lazy" className="hidden md:block w-full h-[75vh] rounded-2xl border border-[var(--card-border)] bg-white" />
          )}
        </article>

        {related.length > 0 && (
          <section className="space-y-3">
            <h2 className="text-lg font-heading font-black text-[var(--text-color)]">More in {resource.folder?.name || section.name}</h2>
            <ResourceList sectionKey={section.key} resources={related} />
          </section>
        )}
        <Link href={sectionPath(section.key)} className="inline-block text-sm font-bold text-amber-600 hover:underline">← All of {section.name}</Link>
      </div>
    </main>
  );
}

/* ── A folder's page ─────────────────────────────────────────────────────── */

async function findFolder(sectionKey: string, slug: string) {
  const section = await getSection(sectionKey);
  const folder = section && foldersOf(section).find(f => f.slug === decodeURIComponent(slug));
  return section && folder ? { section, folder } : null;
}

export async function folderMetadata(sectionKey: string, slug: string): Promise<Metadata> {
  const found = await findFolder(sectionKey, slug);
  if (!found) return { title: 'Folder not found', robots: { index: false } };
  const { section, folder } = found;
  const url = `${SITE_URL}${folderPath(sectionKey, folder.slug)}`;
  const title = `${folder.name} — ${section.name} PDF`;
  const description = clip(`${folder.resources.length} free ${folder.name} PDFs in ${section.name} by Final Attempt: ${folder.resources.slice(0, 4).map(r => r.title).join(', ')}.`);
  return { title, description, alternates: { canonical: url }, openGraph: { title, description, url, siteName: 'Final Attempt' } };
}

export async function FolderPage({ sectionKey, slug }: { sectionKey: string; slug: string }) {
  const found = await findFolder(sectionKey, slug);
  if (!found) notFound();
  const { section, folder } = found;
  const crumbs = [{ name: 'Downloads', href: '/downloads' }, { name: section.name, href: sectionPath(section.key) }, { name: folder.name }];
  return (
    <main className="min-h-screen bg-[var(--bg-color)] font-body">
      <JsonLd data={{
        '@graph': [
          {
            '@type': 'CollectionPage',
            name: `${folder.name} — ${section.name}`,
            url: `${SITE_URL}${folderPath(section.key, folder.slug)}`,
            hasPart: folder.resources.map(r => ({ '@type': 'DigitalDocument', name: r.title, url: `${SITE_URL}${resourcePath(section.key, r.slug)}` })),
          },
          breadcrumbJson(crumbs),
        ],
      }} />
      <div className="max-w-5xl mx-auto px-4 sm:px-6 lg:px-8 py-8 space-y-6">
        <Breadcrumbs items={crumbs} />
        <div className="space-y-1">
          <h1 className="text-2xl sm:text-3xl font-heading font-black text-[var(--text-color)]">{folder.name}</h1>
          <p className="text-sm text-slate-500">{folder.resources.length} {folder.resources.length === 1 ? 'file' : 'files'} in {section.name}</p>
        </div>
        <FolderLinks section={section} current={folder.slug} />
        <ResourceList sectionKey={section.key} resources={folder.resources} />
        <Link href={sectionPath(section.key)} className="inline-block text-sm font-bold text-amber-600 hover:underline">← All of {section.name}</Link>
      </div>
    </main>
  );
}

/* ── Under a section's own page: its folders and every file, as plain links ── */

export async function sectionMetadata(sectionKey: string): Promise<Metadata> {
  const section = await getSection(sectionKey);
  const url = `${SITE_URL}${sectionPath(sectionKey)}`;
  if (!section) return { alternates: { canonical: url } };
  const title = `${section.name} PDF — Free Download`;
  const description = clip(plain(section.description) || `${section.name} by Final Attempt: ${section.resources.slice(0, 4).map(r => r.title).join(', ')} and more, free to read and download.`);
  return { title, description, alternates: { canonical: url }, openGraph: { title, description, url, siteName: 'Final Attempt' } };
}

export async function SectionDirectory({ sectionKey }: { sectionKey: string }) {
  const section = await getSection(sectionKey);
  if (!section || section.resources.length === 0) return null;
  const folders = foldersOf(section);
  return (
    <section aria-labelledby="all-files" className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 pb-12 space-y-4">
      <JsonLd data={{
        '@type': 'CollectionPage',
        name: section.name,
        url: `${SITE_URL}${sectionPath(section.key)}`,
        hasPart: section.resources.map(r => ({ '@type': 'DigitalDocument', name: r.title, url: `${SITE_URL}${resourcePath(section.key, r.slug)}` })),
      }} />
      <h2 id="all-files" className="text-lg font-heading font-black text-[var(--text-color)]">Browse {section.name}</h2>
      {folders.length > 1 && <FolderLinks section={section} />}
      <details className="rounded-2xl border border-[var(--card-border)] bg-[var(--card-bg)] p-4">
        <summary className="cursor-pointer text-sm font-bold text-[var(--text-color)]">All {section.resources.length} files, each on its own page</summary>
        <ul className="mt-3 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-x-6 gap-y-1.5">
          {section.resources.map(r => (
            <li key={r.slug} className="min-w-0">
              <Link href={resourcePath(section.key, r.slug)} className="text-sm text-slate-600 dark:text-slate-300 hover:text-amber-600 break-words">{r.title}</Link>
            </li>
          ))}
        </ul>
      </details>
    </section>
  );
}
