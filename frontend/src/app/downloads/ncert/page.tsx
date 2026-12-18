import NcertBooksPortal from '@/components/downloads/NcertBooksPortal';
import { SectionDirectory, sectionMetadata } from '@/components/downloads/ResourcePages';

export const generateMetadata = () => sectionMetadata('ncert');

export default function Page() {
  return (
    <>
      <NcertBooksPortal />
      <SectionDirectory sectionKey="ncert" />
    </>
  );
}
