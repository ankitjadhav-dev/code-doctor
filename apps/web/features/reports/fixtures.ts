import { analyzeSourceBatch } from '@/features/analyses/deterministic-analyzer';
import { CURRENT_SCORE_VERSION, deriveHealthScores } from '@/features/analyses/analysis-health';

// These documents are parser inputs, never imported as executable repository code.
export const sampleSources = [
  { path: 'src/metrics.ts', content: "export function metric() {\n  console.log('metric');\n  return eval('2 + 2');\n}" },
  { path: 'src/preferences.ts', content: "export function readPreference(raw: string) {\n  // TODO: track invalid preference data\n  try { return JSON.parse(raw); } catch {}\n  return null;\n}" },
  { path: 'src/title.ts', content: "export function title(name: string) {\n  return name.trim();\n}" },
];

export function buildSampleReport() {
  const scan = analyzeSourceBatch(sampleSources);
  const coverage = { filesAnalyzed: scan.filesAnalyzed, skippedFiles: scan.malformedFiles, findingsTruncated: scan.findingsTruncated, scoreVersion: CURRENT_SCORE_VERSION, rulesEvaluated: scan.rulesEvaluated };
  const health = deriveHealthScores(scan.findings, coverage);
  if (!health) throw new Error('Invalid built-in sample');
  return { health, coverage, findings: scan.findings.map((item, i) => ({
    id: 'sample-' + i, category: item.category, severity: item.severity, ruleId: item.ruleId,
    title: item.title, description: item.description,
    evidence: [{ filePath: item.filePath, startLine: item.line, startColumn: item.column, excerpt: item.excerpt }],
  })) };
}
