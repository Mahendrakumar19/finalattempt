'use client';

import RouteError from '@/components/RouteError';

export default function AdminError(props: {
  error: Error & { digest?: string };
  reset?: () => void;
  unstable_retry?: () => void;
}) {
  return <RouteError {...props} scope="Admin" homeHref="/admin" homeLabel="Back to Dashboard" />;
}
