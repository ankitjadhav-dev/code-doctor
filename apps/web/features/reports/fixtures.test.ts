import { expect, it } from 'vitest';
import { buildSampleReport, sampleSources } from './fixtures';

it('uses the real scoring formula and reports locations in real sample inputs', () => {
  const report = buildSampleReport();
  expect(report.coverage).toEqual({ filesAnalyzed: 3, skippedFiles: 0, findingsTruncated: false, scoreVersion: 2, rulesEvaluated: 12 });
  expect(report.health).toMatchObject({ security: 84, maintainability: 94, reliability: 91, codeQuality: 94, overall: 91 });
  expect(report.findings).toHaveLength(4);
  for (const finding of report.findings) {
    const evidence = finding.evidence[0]!;
    const file = sampleSources.find(s => s.path === evidence.filePath)!;
    expect(file.content.split('\n')[evidence.startLine-1]!.slice(evidence.startColumn-1)).toMatch(evidence.excerpt);
  }
});
