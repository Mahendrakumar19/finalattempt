import { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { backendLookup } from '@/utils/seo';
import CustomPageClient from './CustomPageClient';

interface Props {
  params: Promise<{ slug: string }>;
}

async function getPageData(slug: string) {
  const apiBase = process.env.NEXT_PUBLIC_SITE_URL || 'https://finalattemptias.com';
  try {
    const res = await fetch(`${apiBase}/api/custom-pages/${encodeURIComponent(slug)}`, { next: { revalidate: 60 } });
    if (res.ok) {
      const data = await res.json();
      return data?.data || null;
    }
  } catch {}
  return null;
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { slug } = await params;
  const page = await getPageData(slug);

  if (!page) {
    // Only a page the backend says does not exist becomes a 404; an outage keeps the page
    if ((await backendLookup(`/api/custom-pages/${encodeURIComponent(slug)}`)).missing) notFound();
    return {
      title: { absolute: 'Page Not Found | Final Attempt' },
      description: 'The requested page could not be found on Final Attempt.',
    };
  }

  const cleanSlug = slug.replace(/^downloads\//, '').replace(/^p\//, '');
  const title = page.metaTitle || `${page.title} | Final Attempt`;
  const description = page.metaDescription || `Explore ${page.title} on Final Attempt - Premier State PCS & BPSC Mentorship Platform.`;
  const keywords = page.metaKeywords || `${page.title}, BPSC institute, BPSC coaching, civil services, state pcs`;
  const canonicalUrl = `https://finalattemptias.com/p/${cleanSlug}`;

  return {
    title: { absolute: title },
    description,
    keywords,
    alternates: {
      canonical: canonicalUrl,
    },
    openGraph: {
      title,
      description,
      url: canonicalUrl,
      siteName: 'Final Attempt',
      locale: 'en_IN',
      type: 'article',
    },
    twitter: {
      card: 'summary_large_image',
      title,
      description,
    },
  };
}

export default async function CustomDynamicPage({ params }: Props) {
  const { slug } = await params;
  const page = await getPageData(slug);

  const cleanSlug = slug.replace(/^downloads\//, '').replace(/^p\//, '');
  const canonicalUrl = `https://finalattemptias.com/p/${cleanSlug}`;

  const jsonLd = {
    '@context': 'https://schema.org',
    '@type': 'EducationalOrganization',
    'name': page?.title || 'Final Attempt',
    'url': canonicalUrl,
    'description': page?.metaDescription || 'Premier BPSC & State PCS Mentorship Institute',
    'address': {
      '@type': 'PostalAddress',
      'addressLocality': 'Patna',
      'addressRegion': 'Bihar',
      'addressCountry': 'IN'
    }
  };

  return (
    <>
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd) }}
      />
      <CustomPageClient initialPage={page} slug={slug} />
    </>
  );
}
