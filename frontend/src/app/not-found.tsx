import Link from 'next/link';

export default function NotFound() {
  return (
    <div className="min-h-[65vh] flex items-center justify-center px-4 py-16">
      <div className="max-w-md w-full rounded-3xl border border-[var(--card-border)] bg-[var(--card-bg)] p-8 text-center space-y-5 shadow-lg">
        <span className="inline-block px-3 py-1 rounded-full text-xs font-black uppercase tracking-widest bg-amber-500/10 text-amber-600 dark:text-amber-400 border border-amber-500/20">
          404 — Not Found
        </span>
        <div className="space-y-2">
          <h1 className="text-2xl font-heading font-black text-[var(--text-color)]">
            Page not found
          </h1>
          <p className="text-sm text-slate-500 dark:text-slate-400">
            The page you&apos;re looking for may have moved or is no longer available.
          </p>
        </div>
        <div className="flex flex-wrap items-center justify-center gap-3 pt-2">
          <Link
            href="/"
            className="px-5 py-2.5 rounded-xl bg-amber-500 hover:bg-amber-600 text-slate-950 font-bold text-sm transition-colors"
          >
            Back to Home
          </Link>
          <Link
            href="/test-series"
            className="px-5 py-2.5 rounded-xl border border-[var(--card-border)] text-[var(--text-color)] hover:bg-slate-100 dark:hover:bg-slate-800 font-semibold text-sm transition-colors"
          >
            Explore Test Series
          </Link>
        </div>
      </div>
    </div>
  );
}
