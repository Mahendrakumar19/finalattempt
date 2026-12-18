import UsefulDocumentsPortal from '@/components/UsefulDocumentsPortal';
import { SectionDirectory, sectionMetadata } from '@/components/downloads/ResourcePages';

export const generateMetadata = () => sectionMetadata('useful-documents');

export default function Page() {
  return (
    <>
      <UsefulDocumentsPortal />
      <SectionDirectory sectionKey="useful-documents" />
    </>
  );
}
