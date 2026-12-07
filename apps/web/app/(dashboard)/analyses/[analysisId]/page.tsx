import { notFound, redirect } from 'next/navigation';
import Link from 'next/link';
import { Card, CardContent, CardHeader } from '@/components/ui/card';
import { HealthSummary } from '@/components/reports/health-summary';
import { PrintReport } from '@/components/reports/print-report';
import { findAnalysisRunForOrganization } from '@/features/analyses/analysis-run-query.service';
import { requireWorkspace } from '@/server/authorization';
import { CancelAnalysisButton } from '@/features/analyses/cancel-analysis-button';
import { ProcessAnalysisButton } from '@/features/analyses/process-analysis-button';
import { processAction } from '@/features/analyses/analysis-process-policy';
import { RunningRefresh } from '@/features/analyses/running-refresh';
import { deriveHealthScores } from '@/features/analyses/analysis-health';
import { FindingsExplorer } from '@/features/analyses/findings-explorer';
import { AnalysisExplanations } from '@/features/explanations/analysis-explanations';
import { env } from '@/lib/env';

const format = (date: Date) => date.toLocaleString('en', { dateStyle: 'medium', timeStyle: 'short', timeZone: 'UTC' }) + ' UTC';
export default async function AnalysisReportPage({ params }: { params: Promise<{ analysisId: string }> }) {
  const { analysisId } = await params;
  if (analysisId === 'demo-report') redirect('/demo');
  const { organization } = await requireWorkspace();
  const run = await findAnalysisRunForOrganization(analysisId, organization.id);
  if (!run) notFound();
  const complete = run.status === 'COMPLETED';
  const coverage = complete && run.filesAnalyzed !== null && run.skippedFiles !== null && run.findingsTruncated !== null
    ? { filesAnalyzed: run.filesAnalyzed, skippedFiles: run.skippedFiles, findingsTruncated: run.findingsTruncated, scoreVersion: run.scoreVersion, rulesEvaluated: run.rulesEvaluated } : null;
  const health = coverage ? deriveHealthScores(run.findings, coverage) : null;
  const finished = run.completedAt ?? run.failedAt;
  const elapsed = run.startedAt && finished && +finished >= +run.startedAt ? (+finished - +run.startedAt) / 1000 : null;
  const action = processAction(run);
  return <div className="report-document mx-auto max-w-5xl space-y-5"><header className="mb-6"><div className="flex flex-wrap items-center justify-between gap-3 print:hidden"><Link href="/dashboard" className="text-sm text-cyan-700 dark:text-cyan-300">← Analysis history</Link>{complete && <PrintReport />}</div>
    <p className="eyebrow mt-5">Commit report · {run.status}</p><h1 className="mt-2 break-all text-3xl font-semibold tracking-tight">{run.repository.fullName}</h1>
    <p className="mt-2 break-all font-mono text-sm text-slate-500">{run.branch} · {run.commitSha}</p></header>
    <Card className="report-panel"><CardHeader><h2 className="font-semibold">{complete ? 'Analysis complete' : 'Analysis request'}</h2><p className="text-sm text-slate-500">{run.statusDetail}</p></CardHeader>
    <CardContent><p className="text-xs text-slate-500">Queued {format(run.queuedAt ?? run.createdAt)} · Processing attempts: {run.attempts}{elapsed !== null && <> · Last attempt: {elapsed.toFixed(1)} s</>}</p>
      {action && <ProcessAnalysisButton analysisId={run.id} label={action} />}{run.status === 'QUEUED' && <CancelAnalysisButton analysisId={run.id} />}
      {run.status === 'RUNNING' && <RunningRefresh until={run.leaseExpiresAt?.getTime() ?? 0} />}
      <details className="mt-4 text-sm print:hidden"><summary className="cursor-pointer font-medium">Activity timeline ({run.events.length})</summary><ol className="mt-3 space-y-3 border-l pl-4">{run.events.map(e => <li key={e.id}><p className="font-medium">{e.type.replaceAll('_', ' ')}</p><p>{e.message}</p><time className="text-xs text-slate-500">{format(e.createdAt)}</time></li>)}</ol></details>
    </CardContent></Card>
    {complete && <><Card className="report-panel"><CardHeader><p className="eyebrow print:hidden">Deterministic results</p><h2 className="mt-1 text-xl font-semibold">Code health · scanned sample</h2></CardHeader><CardContent>
      {health && coverage ? <HealthSummary health={health} coverage={coverage} /> : <p>No coverage baseline was recorded for this run, so no health score is shown. Start a new run for current scoring.</p>}
      </CardContent></Card>
      <Card className="report-panel"><CardHeader className="print:hidden"><h2 className="text-xl font-semibold">Findings &amp; evidence</h2><p className="mt-1 text-sm text-slate-600 dark:text-slate-300">Review each rule once. Expand a location to inspect its evidence and remediation options.</p></CardHeader><CardContent><FindingsExplorer analysisId={run.id} aiConfigured={Boolean(env.GEMINI_API_KEY)} findings={run.findings.map(({ id, category, severity, ruleId, title, description, evidence }) => ({ id, category, severity, ruleId, title, description, evidence: evidence.map(({filePath,startLine,startColumn,excerpt}) => ({filePath,startLine,startColumn,excerpt: run.filesAnalyzed === null ? null : excerpt})) }))} /></CardContent></Card>
      {run.findings.length > 0 && <div className="print:hidden"><AnalysisExplanations analysisId={run.id} configured={Boolean(env.GEMINI_API_KEY)} /></div>}</>}
    </div>;
}
