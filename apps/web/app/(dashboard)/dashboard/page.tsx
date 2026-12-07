import { Activity, ArrowDownRight, ArrowRight, ArrowUpRight, CheckCheck, CircleAlert, GitBranch, GitFork, Github, Plus } from 'lucide-react';
import Link from 'next/link';
import { buttonVariants } from '@/components/ui/button';
import { Card, CardHeader, CardContent } from '@/components/ui/card';
import { SeverityBadge } from '@/components/reports/severity-badge';
import { requireWorkspace } from '@/server/authorization';
import { HISTORY_PAGE_SIZE, listAnalysisRunsForOrganization, workspaceOverview } from '@/features/analyses/analysis-run-query.service';

const statusColor: Record<string, string> = {
  COMPLETED: 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-300',
  FAILED: 'bg-rose-100 text-rose-800 dark:bg-rose-950 dark:text-rose-300',
  RUNNING: 'bg-cyan-100 text-cyan-800 dark:bg-cyan-950 dark:text-cyan-300',
  QUEUED: 'bg-amber-100 text-amber-800 dark:bg-amber-950 dark:text-amber-300',
};
export default async function DashboardPage({ searchParams }: { searchParams: Promise<{ page?: string }> }) {
  const { organization } = await requireWorkspace();
  const raw = (await searchParams).page;
  const page = raw && /^[1-9]\d{0,3}$/.test(raw) ? Number(raw) : 1;
  const [summary, results] = await Promise.all([workspaceOverview(organization.id), listAnalysisRunsForOrganization(organization.id, page)]);
  const rows = results.slice(0, HISTORY_PAGE_SIZE);
  const { latest, comparison } = summary;
  const TrendIcon = comparison && comparison.delta < 0 ? ArrowDownRight : ArrowUpRight;
  return <div className="space-y-6">
    <header className="flex flex-wrap items-end justify-between gap-4">
      <div><p className="eyebrow">{organization.name}</p><h1 className="mt-2 text-3xl font-semibold tracking-tight sm:text-4xl">Workspace overview</h1><p className="mt-2 text-sm text-slate-600 dark:text-slate-400">Repository health, recent activity, and your next review.</p></div>
      <Link href="/analyses/new" className={buttonVariants()}><Plus aria-hidden size={16} />New analysis</Link>
    </header>
    <section aria-label="Workspace totals" className="grid grid-cols-2 gap-3 xl:grid-cols-4">
      {([{ title: 'Total analyses', value: summary.total, Icon: Activity }, { title: 'Completed', value: summary.completed, Icon: CheckCheck },
        { title: 'Failed', value: summary.failed, Icon: CircleAlert }, { title: 'Connected repositories', value: summary.repositories, Icon: GitFork }]).map(({ title, value, Icon }) =>
        <Card key={title} className="min-w-0 p-4"><Icon aria-hidden size={17} className="mb-3 text-cyan-700 dark:text-cyan-300" /><p className="text-sm text-slate-600 dark:text-slate-400">{title}</p><strong className="mt-1 block text-2xl font-semibold tabular-nums">{value.toLocaleString('en')}</strong></Card>)}
    </section>
    <div className="grid gap-4 md:grid-cols-2">
      <Card><CardHeader><p className="eyebrow">Health signal</p><h2 className="mt-1 font-semibold">Latest scored analysis</h2></CardHeader><CardContent>
        {latest ? <><div className="flex flex-wrap items-baseline gap-3"><span className="text-4xl font-semibold tabular-nums">{latest.score}<small className="text-sm font-normal text-slate-500"> / 100</small></span>
          <Link className="break-all text-sm font-medium text-cyan-700 underline underline-offset-2 dark:text-cyan-300" href={'/analyses/' + latest.id}>{latest.name}</Link></div>
          <p className="my-2 break-all font-mono text-xs text-slate-600 dark:text-slate-300">{latest.branch} · {latest.commit?.slice(0, 10)} · scoring v{latest.scoreVersion}{latest.rulesEvaluated != null && <> · {latest.rulesEvaluated} rules</>}</p>
          <p className="mt-3 text-xs font-semibold">Retained findings in this report</p>
          <ul aria-label="Latest report severity distribution" className="mb-3 mt-1 flex flex-wrap gap-1">{Object.entries(latest.severityDistribution).map(([severity, count]) => <li key={severity}><SeverityBadge severity={severity} count={count} /></li>)}</ul>
          {comparison ? <Link href={'/analyses/' + comparison.id} className="inline-flex items-center gap-1 text-sm underline underline-offset-2"><TrendIcon size={15} aria-hidden />{comparison.delta > 0 ? '+' : ''}{comparison.delta} points vs. previous comparable commit</Link>
            : <p className="text-xs text-slate-600 dark:text-slate-400">{latest.limited ? 'Limited scan; no trend comparison.' : 'No earlier comparable scan for this repository and branch.'}</p>}
          <details className="mt-2 text-xs text-slate-600 dark:text-slate-300"><summary className="cursor-pointer">What makes scans comparable?</summary><p className="mt-1">A different commit on the same repository and branch, using the same scoring method and rule breadth, with equal analyzed file counts and no skipped files or truncated findings. A point change describes the sample, not the entire codebase.</p></details></>
          : <p className="text-sm text-slate-600 dark:text-slate-400">No measured score yet. Complete a scan to see its sample-based health score here.</p>}
      </CardContent></Card>
      <Card><CardHeader><p className="eyebrow">Source access</p><h2 className="mt-1 flex items-center gap-2 font-semibold"><Github aria-hidden size={18} />GitHub connection</h2></CardHeader><CardContent>
        <p className="text-sm text-slate-600 dark:text-slate-400">{summary.installations ? `${summary.installations} linked installation${summary.installations === 1 ? '' : 's'}. Repository count reflects last-synchronized, non-archived selections. Access is checked again before scanning.` : 'No installation is linked. Connect the read-only GitHub App and select the repositories you want to review.'}</p>
        <Link className="mt-4 inline-flex items-center gap-1 text-sm font-semibold text-cyan-700 dark:text-cyan-300" href={summary.installations ? '/settings' : '/analyses/new'}>{summary.installations ? 'Manage connections' : 'Connect GitHub'}<ArrowRight aria-hidden size={15} /></Link>
      </CardContent></Card>
    </div>
    <Card><CardHeader><p className="eyebrow">Activity</p><h2 className="mt-1 text-lg font-semibold">Analysis history</h2><p className="text-sm text-slate-600 dark:text-slate-400">Newest requests first · Page {page}</p></CardHeader><CardContent>
      {rows.length ? <ul className="divide-y dark:divide-slate-800">{rows.map(run => <li key={run.id}>
        <Link href={'/analyses/' + run.id} className="flex flex-wrap items-center justify-between gap-3 rounded py-4 hover:text-cyan-700 dark:hover:text-cyan-300">
          <div className="min-w-0"><h3 className="break-all font-semibold">{run.repository.fullName}</h3><p className="mt-1 flex flex-wrap items-center gap-2 break-all font-mono text-xs text-slate-500"><GitBranch aria-hidden size={13} />{run.branch || 'No branch'} · {run.commitSha?.slice(0, 10) || 'No commit'}</p></div>
          <div className="text-sm sm:text-right"><span className={'rounded-full px-2 py-1 text-xs font-medium ' + (statusColor[run.status] ?? 'bg-slate-100 dark:bg-slate-800')}>{run.status.toLowerCase()}</span>
            <p className="mt-2 text-xs text-slate-600 dark:text-slate-400">{run.status === 'COMPLETED' && run._count.findings + ' findings · '}{run.createdAt.toLocaleDateString('en', { dateStyle: 'medium' })}</p></div>
        </Link></li>)}</ul>
        : <div className="rounded-lg border border-dashed p-6"><h3 className="font-medium">{page === 1 ? 'Start your first review' : 'No analyses on this page'}</h3>
          <p className="mt-2 max-w-xl text-sm text-slate-600 dark:text-slate-400">Select a connected repository and branch, then run a bounded JavaScript/TypeScript scan on its pinned commit.</p>
          <Link href="/analyses/new" className="mt-4 inline-flex items-center gap-1 font-medium text-cyan-700 dark:text-cyan-300">Create an analysis <ArrowRight size={15} aria-hidden /></Link></div>}
      <nav aria-label="History pages" className="mt-4 flex justify-between text-sm text-cyan-700 dark:text-cyan-300">
        {page > 1 && <Link href={'/dashboard?page=' + (page - 1)}>← Newer</Link>}{results.length > rows.length && page < 9999 && <Link className="ml-auto" href={'/dashboard?page=' + (page + 1)}>Older →</Link>}
      </nav></CardContent></Card>
  </div>;
}
