import type { Metadata } from 'next';
import { cache } from 'react';
import { notFound } from 'next/navigation';
import FormView from '@/components/forms/FormView';
import type { FormContent } from '@/components/forms/types';

const BACKEND_URL = (process.env.NEXT_PUBLIC_BACKEND_URL || 'http://127.0.0.1:5000').replace(/\/+$/, '');
type Params = { params: Promise<{ slug: string }> };

// Always the form as it is now: a closed or changed form must not be shown from an old copy
const load = cache(async (slug: string): Promise<FormContent & { open: boolean }> => {
  const res = await fetch(`${BACKEND_URL}/api/forms/${encodeURIComponent(slug)}`, { cache: 'no-store' });
  if (res.status === 404) notFound();
  if (!res.ok) throw new Error(`The form could not be loaded (${res.status}).`);
  return (await res.json()).data;
});

export async function generateMetadata({ params }: Params): Promise<Metadata> {
  const form = await load((await params).slug);
  const description = (form.intro || form.intro_hi || 'Fill this form from Final Attempt.').slice(0, 155);
  return {
    title: { absolute: `${form.title} | Final Attempt` }, description, robots: { index: false },
    openGraph: { title: form.title, description, siteName: 'Final Attempt', images: [{ url: '/og-image.jpg', width: 1200, height: 630 }] },
  };
}

export default async function Page({ params }: Params) {
  const { slug } = await params, form = await load(slug);
  return <div className="max-w-2xl mx-auto px-4 sm:px-6 py-8"><FormView form={form} slug={slug} open={form.open} /></div>;
}
