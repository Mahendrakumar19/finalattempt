'use client';

import { useEffect } from 'react';
import './globals.css';

// Replaces the root layout when it crashes, so it cannot rely on Header,
// providers or next/font — only globals.css and plain markup.
export default function GlobalError({
  error,
  unstable_retry,
}: {
  error: Error & { digest?: string };
  unstable_retry: () => void;
}) {
  useEffect(() => {
    console.error('[Global ErrorBoundary]', error);
  }, [error]);

  return (
    <html lang="en">
      <body className="min-h-screen flex items-center justify-center px-4 bg-slate-50 text-slate-900 font-sans antialiased">
        <title>Something went wrong | Final Attempt</title>
        <div role="alert" className="max-w-md w-full rounded-3xl border border-slate-200 bg-white p-8 text-center space-y-5 shadow-lg">
          <div aria-hidden="true" className="mx-auto w-14 h-14 rounded-2xl bg-rose-500/10 border border-rose-500/20 flex items-center justify-center text-rose-500 text-2xl font-black">
            !
          </div>
          <div className="space-y-2">
            <h1 className="text-xl font-black">Final Attempt is having trouble</h1>
            <p className="text-sm text-slate-500">
              Something broke while loading the site. Please try again in a moment.
            </p>
            {error.digest && (
              <p className="text-[11px] font-mono text-slate-400">Ref: {error.digest}</p>
            )}
          </div>
          <div className="flex flex-wrap items-center justify-center gap-3 pt-2">
            <button
              type="button"
              onClick={() => unstable_retry()}
              className="px-5 py-2.5 rounded-xl bg-amber-500 hover:bg-amber-600 text-slate-950 font-bold text-sm transition-colors cursor-pointer"
            >
              Try Again
            </button>
            {/* Plain <a> on purpose: a full reload is the safest recovery when the root layout failed. */}
            {/* eslint-disable-next-line @next/next/no-html-link-for-pages */}
            <a
              href="/"
              className="px-5 py-2.5 rounded-xl border border-slate-200 text-slate-700 hover:bg-slate-100 font-semibold text-sm transition-colors"
            >
              Go Home
            </a>
          </div>
        </div>
      </body>
    </html>
  );
}
