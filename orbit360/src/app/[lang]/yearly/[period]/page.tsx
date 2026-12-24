import { CompilationPage, compilationMetadata } from '@/components/Compilation';

export const generateMetadata = ({ params }: PageProps<'/[lang]/yearly/[period]'>) => compilationMetadata('yearly', params);

export default function Page({ params }: PageProps<'/[lang]/yearly/[period]'>) {
  return <CompilationPage type="yearly" params={params} />;
}
