export default function StudentLoading() {
  return (
    <div
      role="status"
      className="min-h-screen bg-gradient-to-br from-slate-950 via-blue-950 to-slate-900 flex items-center justify-center"
    >
      <div className="flex flex-col items-center gap-4">
        <div aria-hidden="true" className="w-12 h-12 border-2 border-blue-500/30 border-t-blue-400 rounded-full animate-spin" />
        <p className="text-slate-400 text-sm font-medium">Loading your dashboard...</p>
      </div>
    </div>
  );
}
