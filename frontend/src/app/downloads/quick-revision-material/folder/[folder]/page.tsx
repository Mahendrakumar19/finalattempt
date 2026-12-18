import { FolderPage, folderMetadata } from '@/components/downloads/ResourcePages';

type Props = { params: Promise<{ folder: string }> };

export async function generateMetadata({ params }: Props) {
  return folderMetadata('quick-revision-material', (await params).folder);
}

export default async function Page({ params }: Props) {
  return <FolderPage sectionKey="quick-revision-material" slug={(await params).folder} />;
}
