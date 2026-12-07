import { Card, CardContent, CardHeader } from '@/components/ui/card';
import { FindingsExplorer } from '@/features/analyses/findings-explorer';
import { buildSampleReport } from '@/features/reports/fixtures';
import { HealthSummary } from './health-summary';
import { PrintReport } from './print-report';

export function ReportPreview() {
  const { health, coverage, findings } = buildSampleReport();
  return <div className="space-y-6">
    <Card className="report-panel"><CardHeader><div className="flex flex-wrap items-center justify-between gap-3">
      <div><p className="eyebrow">Deterministic results</p><h2 className="mt-1 text-xl font-semibold">Code health · sample project</h2></div>
      <PrintReport /></div></CardHeader><CardContent><HealthSummary health={health} coverage={coverage} /></CardContent></Card>
    <Card className="report-panel"><CardHeader className="print:hidden"><h2 className="text-xl font-semibold">Findings &amp; evidence</h2></CardHeader>
      <CardContent><FindingsExplorer findings={findings} /></CardContent></Card>
  </div>;
}
