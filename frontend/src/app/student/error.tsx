'use client';

import RouteError from '@/components/RouteError';

export default function StudentError(props: {
  error: Error & { digest?: string };
  reset?: () => void;
  unstable_retry?: () => void;
}) {
  return <RouteError {...props} scope="Student" homeHref="/student/dashboard" homeLabel="Back to Dashboard" />;
}
