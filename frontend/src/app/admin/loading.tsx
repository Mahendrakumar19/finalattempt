export default function AdminLoading() {
  return (
    <div role="status" className="min-h-[70vh] flex items-center justify-center">
      <div className="flex flex-col items-center gap-4">
        <div aria-hidden="true" className="w-12 h-12 border-2 border-amber-500/30 border-t-amber-500 rounded-full animate-spin" />
        <p className="text-slate-500 dark:text-slate-400 text-sm font-medium">Loading admin console...</p>
      </div>
    </div>
  );
}
