import ValueAdditionPortal from '@/components/ValueAdditionPortal';
import { SectionDirectory, sectionMetadata } from '@/components/downloads/ResourcePages';

export const generateMetadata = () => sectionMetadata('value-added-mains');

export default function Page() {
  return (
    <>
      <ValueAdditionPortal />
      <SectionDirectory sectionKey="value-added-mains" />
    </>
  );
}
