import { FolderPage, folderMetadata } from '@/components/downloads/ResourcePages';

type Props = { params: Promise<{ folder: string }> };

export async function generateMetadata({ params }: Props) {
  return folderMetadata('fa-publication', (await params).folder);
}

export default async function Page({ params }: Props) {
  return <FolderPage sectionKey="fa-publication" slug={(await params).folder} />;
}
