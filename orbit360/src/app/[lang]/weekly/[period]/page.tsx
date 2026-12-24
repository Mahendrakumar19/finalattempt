import { CompilationPage, compilationMetadata } from '@/components/Compilation';

export const generateMetadata = ({ params }: PageProps<'/[lang]/weekly/[period]'>) => compilationMetadata('weekly', params);

export default function Page({ params }: PageProps<'/[lang]/weekly/[period]'>) {
  return <CompilationPage type="weekly" params={params} />;
}
