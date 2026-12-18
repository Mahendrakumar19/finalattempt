import { ResourcePage, resourceMetadata } from '@/components/downloads/ResourcePages';

type Props = { params: Promise<{ item: string }> };

export async function generateMetadata({ params }: Props) {
  return resourceMetadata('useful-documents', (await params).item);
}

export default async function Page({ params }: Props) {
  return <ResourcePage sectionKey="useful-documents" slug={(await params).item} />;
}
