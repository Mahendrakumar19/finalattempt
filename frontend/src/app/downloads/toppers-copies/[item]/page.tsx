import { ResourcePage, resourceMetadata } from '@/components/downloads/ResourcePages';

type Props = { params: Promise<{ item: string }> };

export async function generateMetadata({ params }: Props) {
  return resourceMetadata('toppers-copies', (await params).item);
}

export default async function Page({ params }: Props) {
  return <ResourcePage sectionKey="toppers-copies" slug={(await params).item} />;
}
