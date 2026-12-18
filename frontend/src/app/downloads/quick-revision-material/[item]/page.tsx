import { ResourcePage, resourceMetadata } from '@/components/downloads/ResourcePages';

type Props = { params: Promise<{ item: string }> };

export async function generateMetadata({ params }: Props) {
  return resourceMetadata('quick-revision-material', (await params).item);
}

export default async function Page({ params }: Props) {
  return <ResourcePage sectionKey="quick-revision-material" slug={(await params).item} />;
}
