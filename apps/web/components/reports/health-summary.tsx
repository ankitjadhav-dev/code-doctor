import { type deriveHealthScores, getScoringMethod, type ScanCoverage } from '@/features/analyses/analysis-health';
import { ScoreRing } from './score-ring';
import { SeverityBadge } from './severity-badge';

type Health = NonNullable<ReturnType<typeof deriveHealthScores>>;
export function HealthSummary({ health, coverage }: { health: Health; coverage: ScanCoverage }) {
  const scoringMethod = getScoringMethod(coverage.scoreVersion ?? 1);
  return <>
    <div className="report-scores grid items-center gap-6 sm:grid-cols-[auto_1fr]">
      <div><ScoreRing score={health.overall} /><p className="mt-1 text-center text-xs">Overall / 100</p></div>
      <dl className="grid gap-4 sm:grid-cols-2">{([
        ['Security',health.security], ['Maintainability',health.maintainability],
        ['Reliability',health.reliability], ['Code quality',health.codeQuality],
      ] as const).map(([label,score]) => <div key={label}><dt className="text-sm">{label}</dt>
        <dd className="font-semibold">{score}<span className="text-xs font-normal text-slate-500"> / 100</span></dd>
        <div aria-hidden="true" className="mt-1 h-1.5 rounded bg-slate-200 dark:bg-slate-700"><div className="h-full rounded bg-cyan-500" style={{ width: score+'%' }} /></div>
      </div>)}</dl>
    </div>
    <div className="report-coverage my-5 rounded-lg border p-4 text-sm dark:border-slate-700"><strong>{health.limited ? 'Partial coverage' : 'Bounded JS/TS scan'}</strong>
      <p>{coverage.filesAnalyzed} files analyzed · {coverage.skippedFiles} eligible files skipped{coverage.rulesEvaluated != null && <> · {coverage.rulesEvaluated} rules evaluated</>}. Dependencies, generated files and unsupported languages are outside scope.</p>
      {coverage.findingsTruncated && <p>The findings cap was reached. Scores describe the retained results only.</p>}</div>
    <h3 className="mb-2 text-sm font-semibold">Retained findings by severity</h3>
    <ul aria-label="Severity distribution" className="flex flex-wrap gap-2">{Object.entries(health.severityDistribution).map(([severity,n]) => <li key={severity}><SeverityBadge severity={severity} count={n} /></li>)}</ul>
    <details className="mt-4 text-sm print:hidden"><summary className="cursor-pointer">How scores are calculated · version {coverage.scoreVersion ?? 1}</summary><p className="mt-2">{scoringMethod}</p></details>
    <p className="mt-3 hidden text-xs print:block">{scoringMethod}</p>
    <p className="mt-3 text-xs text-slate-500">Rule matches are review prompts, not proof of vulnerabilities. This is not a comprehensive security assessment.</p>
  </>;
}
