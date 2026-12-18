import { ResourcePage, resourceMetadata } from '@/components/downloads/ResourcePages';

type Props = { params: Promise<{ item: string }> };

export async function generateMetadata({ params }: Props) {
  return resourceMetadata('fa-publication', (await params).item);
}

export default async function Page({ params }: Props) {
  return <ResourcePage sectionKey="fa-publication" slug={(await params).item} />;
}
