import { FolderPage, folderMetadata } from '@/components/downloads/ResourcePages';

type Props = { params: Promise<{ folder: string }> };

export async function generateMetadata({ params }: Props) {
  return folderMetadata('toppers-copies', (await params).folder);
}

export default async function Page({ params }: Props) {
  return <FolderPage sectionKey="toppers-copies" slug={(await params).folder} />;
}
