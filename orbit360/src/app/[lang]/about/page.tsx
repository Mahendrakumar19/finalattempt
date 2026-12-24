import { LegalPage, legalMetadata } from '@/components/LegalPage';

export const generateMetadata = ({ params }: PageProps<'/[lang]/about'>) => legalMetadata('about', params);

export default function Page({ params }: PageProps<'/[lang]/about'>) {
  return <LegalPage k="about" params={params} />;
}
