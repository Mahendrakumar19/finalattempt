import CustomDownloadsPortal from '@/components/downloads/CustomDownloadsPortal';
import { SectionDirectory, sectionMetadata } from '@/components/downloads/ResourcePages';

type Props = { params: Promise<{ slug: string }> };

export async function generateMetadata({ params }: Props) {
  return sectionMetadata((await params).slug);
}

export default async function Page({ params }: Props) {
  const { slug } = await params;
  return (
    <>
      <CustomDownloadsPortal />
      <SectionDirectory sectionKey={slug} />
    </>
  );
}
