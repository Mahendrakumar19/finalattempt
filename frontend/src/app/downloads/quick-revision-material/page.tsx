import QuickRevisionPortal from '@/components/QuickRevisionPortal';
import { SectionDirectory, sectionMetadata } from '@/components/downloads/ResourcePages';

export const generateMetadata = () => sectionMetadata('quick-revision-material');

export default function Page() {
  return (
    <>
      <QuickRevisionPortal pageSlug="downloads/quick-revision-material" />
      <SectionDirectory sectionKey="quick-revision-material" />
    </>
  );
}
