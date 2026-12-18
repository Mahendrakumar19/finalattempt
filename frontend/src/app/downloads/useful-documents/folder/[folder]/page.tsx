import { FolderPage, folderMetadata } from '@/components/downloads/ResourcePages';

type Props = { params: Promise<{ folder: string }> };

export async function generateMetadata({ params }: Props) {
  return folderMetadata('useful-documents', (await params).folder);
}

export default async function Page({ params }: Props) {
  return <FolderPage sectionKey="useful-documents" slug={(await params).folder} />;
}
