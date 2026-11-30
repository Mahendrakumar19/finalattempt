export default function Loading() {
  return (
    <div
      role="status"
      aria-label="Loading page content"
      className="min-h-[60vh] max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-12 space-y-8 animate-pulse"
    >
      <div className="space-y-3 max-w-2xl">
        <div className="h-4 w-32 rounded-full bg-slate-200 dark:bg-slate-800" />
        <div className="h-10 w-3/4 rounded-2xl bg-slate-200 dark:bg-slate-800" />
        <div className="h-4 w-2/3 rounded-lg bg-slate-200 dark:bg-slate-800" />
      </div>

      <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
        {[0, 1, 2].map((i) => (
          <div
            key={i}
            className="h-64 rounded-3xl border border-[var(--card-border)] bg-[var(--card-bg)] p-6 space-y-4"
          >
            <div className="h-32 rounded-2xl bg-slate-200 dark:bg-slate-800" />
            <div className="h-4 w-3/4 rounded bg-slate-200 dark:bg-slate-800" />
            <div className="h-3 w-1/2 rounded bg-slate-200 dark:bg-slate-800" />
          </div>
        ))}
      </div>
      <span className="sr-only">Loading...</span>
    </div>
  );
}
