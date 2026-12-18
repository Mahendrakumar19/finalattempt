import ToppersCopiesPortal from '@/components/ToppersCopiesPortal';
import { SectionDirectory, sectionMetadata } from '@/components/downloads/ResourcePages';

export const generateMetadata = () => sectionMetadata('toppers-copies');

export default function Page() {
  return (
    <>
      <ToppersCopiesPortal />
      <SectionDirectory sectionKey="toppers-copies" />
    </>
  );
}
