import PublicationsStorefront from '@/components/PublicationsStorefront';
import { SectionDirectory, sectionMetadata } from '@/components/downloads/ResourcePages';

export const generateMetadata = () => sectionMetadata('fa-publication');

export default function Page() {
  return (
    <>
      <PublicationsStorefront />
      <SectionDirectory sectionKey="fa-publication" />
    </>
  );
}
