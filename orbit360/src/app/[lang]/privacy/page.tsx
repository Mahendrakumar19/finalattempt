import { LegalPage, legalMetadata } from '@/components/LegalPage';

export const generateMetadata = ({ params }: PageProps<'/[lang]/privacy'>) => legalMetadata('privacy', params);

export default function Page({ params }: PageProps<'/[lang]/privacy'>) {
  return <LegalPage k="privacy" params={params} />;
}
