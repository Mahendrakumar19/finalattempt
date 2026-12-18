import PyqPage from '@/app/pyq/page';
import { SectionDirectory, sectionMetadata } from '@/components/downloads/ResourcePages';

export const generateMetadata = () => sectionMetadata('pyq');

export default function Page() {
  return (
    <>
      <PyqPage />
      <SectionDirectory sectionKey="pyq" />
    </>
  );
}
