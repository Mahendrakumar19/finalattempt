'use client';

import { useEffect } from 'react';
import Link from 'next/link';

type RouteErrorProps = {
  error: Error & { digest?: string };
  unstable_retry?: () => void;
  reset?: () => void;
  /** Where the secondary button sends the user. */
  homeHref?: string;
  homeLabel?: string;
  /** Label used in the console log so errors can be traced to a segment. */
  scope?: string;
};

export default function RouteError({
  error,
  unstable_retry,
  reset,
  homeHref = '/',
  homeLabel = 'Go Home',
  scope = 'App',
}: RouteErrorProps) {
  useEffect(() => {
    console.error(`[${scope} ErrorBoundary]`, error);
  }, [error, scope]);

  const handleRetry = () => {
    if (unstable_retry) {
      unstable_retry();
    } else if (reset) {
      reset();
    } else {
      window.location.reload();
    }
  };

  return (
    <div role="alert" className="min-h-[65vh] flex items-center justify-center px-4 py-16">
      <div className="max-w-md w-full rounded-3xl border border-[var(--card-border)] bg-[var(--card-bg)] p-8 text-center space-y-5 shadow-lg">
        <div
          aria-hidden="true"
          className="mx-auto w-14 h-14 rounded-2xl bg-rose-500/10 border border-rose-500/20 flex items-center justify-center text-rose-500 text-2xl font-black"
        >
          !
        </div>
        <div className="space-y-2">
          <h1 className="text-xl font-heading font-black text-[var(--text-color)]">
            Something went wrong
          </h1>
          <p className="text-sm text-slate-500 dark:text-slate-400">
            We couldn&apos;t load this page cleanly. Please try again or go back.
          </p>
          {error.digest && (
            <p className="text-[11px] font-mono text-slate-400 dark:text-slate-500">
              Ref: {error.digest}
            </p>
          )}
        </div>
        <div className="flex flex-wrap items-center justify-center gap-3 pt-2">
          <button
            type="button"
            onClick={handleRetry}
            className="px-5 py-2.5 rounded-xl bg-amber-500 hover:bg-amber-600 text-slate-950 font-bold text-sm transition-colors cursor-pointer"
          >
            Try Again
          </button>
          <Link
            href={homeHref}
            className="px-5 py-2.5 rounded-xl border border-[var(--card-border)] text-[var(--text-color)] hover:bg-slate-100 dark:hover:bg-slate-800 font-semibold text-sm transition-colors"
          >
            {homeLabel}
          </Link>
        </div>
      </div>
    </div>
  );
}
