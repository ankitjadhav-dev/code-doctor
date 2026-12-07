export default function DashboardLoading() {
  return <div role="status" className="space-y-5">
    <p className="text-sm font-medium text-slate-600 dark:text-slate-300">Loading your workspace…</p>
    <div aria-hidden="true" className="space-y-5 motion-safe:animate-pulse">
      <div className="h-8 w-full max-w-72 rounded bg-slate-200 dark:bg-slate-800" />
      <div className="grid gap-5 lg:grid-cols-2">{[0, 1].map(i => <div key={i} className="h-48 rounded-xl border bg-slate-100 dark:bg-slate-900" />)}</div>
    </div>
  </div>;
}
