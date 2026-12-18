import { ResourcePage, resourceMetadata } from '@/components/downloads/ResourcePages';

type Props = { params: Promise<{ item: string }> };

export async function generateMetadata({ params }: Props) {
  return resourceMetadata('rapid-revision', (await params).item);
}

export default async function Page({ params }: Props) {
  return <ResourcePage sectionKey="rapid-revision" slug={(await params).item} />;
}
