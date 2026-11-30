'use client';

import RouteError from '@/components/RouteError';

export default function FacultyError(props: {
  error: Error & { digest?: string };
  reset?: () => void;
  unstable_retry?: () => void;
}) {
  return <RouteError {...props} scope="Faculty" homeHref="/faculty/dashboard" homeLabel="Back to Dashboard" />;
}
