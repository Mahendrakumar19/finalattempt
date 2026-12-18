import { FolderPage, folderMetadata } from '@/components/downloads/ResourcePages';

type Props = { params: Promise<{ slug: string; folder: string }> };

export async function generateMetadata({ params }: Props) {
  const { slug, folder } = await params;
  return folderMetadata(slug, folder);
}

export default async function Page({ params }: Props) {
  const { slug, folder } = await params;
  return <FolderPage sectionKey={slug} slug={folder} />;
}
