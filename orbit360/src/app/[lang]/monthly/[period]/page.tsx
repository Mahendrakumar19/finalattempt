import { CompilationPage, compilationMetadata } from '@/components/Compilation';

export const generateMetadata = ({ params }: PageProps<'/[lang]/monthly/[period]'>) => compilationMetadata('monthly', params);

export default function Page({ params }: PageProps<'/[lang]/monthly/[period]'>) {
  return <CompilationPage type="monthly" params={params} />;
}
