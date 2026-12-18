import { ResourcePage, resourceMetadata } from '@/components/downloads/ResourcePages';

type Props = { params: Promise<{ slug: string; item: string }> };

export async function generateMetadata({ params }: Props) {
  const { slug, item } = await params;
  return resourceMetadata(slug, item);
}

export default async function Page({ params }: Props) {
  const { slug, item } = await params;
  return <ResourcePage sectionKey={slug} slug={item} />;
}
