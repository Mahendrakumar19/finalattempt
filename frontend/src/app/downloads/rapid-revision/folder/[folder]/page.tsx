import { FolderPage, folderMetadata } from '@/components/downloads/ResourcePages';

type Props = { params: Promise<{ folder: string }> };

export async function generateMetadata({ params }: Props) {
  return folderMetadata('rapid-revision', (await params).folder);
}

export default async function Page({ params }: Props) {
  return <FolderPage sectionKey="rapid-revision" slug={(await params).folder} />;
}
