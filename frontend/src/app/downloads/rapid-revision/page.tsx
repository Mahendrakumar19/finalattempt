import RapidRevisionPortal from '@/components/RapidRevisionPortal';
import { SectionDirectory, sectionMetadata } from '@/components/downloads/ResourcePages';

export const generateMetadata = () => sectionMetadata('rapid-revision');

export default function Page() {
  return (
    <>
      <RapidRevisionPortal pageSlug="downloads/rapid-revision" />
      <SectionDirectory sectionKey="rapid-revision" />
    </>
  );
}
