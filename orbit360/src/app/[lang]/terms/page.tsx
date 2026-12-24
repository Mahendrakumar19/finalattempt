import { LegalPage, legalMetadata } from '@/components/LegalPage';

export const generateMetadata = ({ params }: PageProps<'/[lang]/terms'>) => legalMetadata('terms', params);

export default function Page({ params }: PageProps<'/[lang]/terms'>) {
  return <LegalPage k="terms" params={params} />;
}
