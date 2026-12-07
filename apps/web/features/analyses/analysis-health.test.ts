import { expect, it } from 'vitest';
import { deriveHealthScores } from './analysis-health';

it('derives dimensional scores, overall, severity counts and limitations from the persisted sample', () => {
  const coverage = { filesAnalyzed: 4, skippedFiles: 1, findingsTruncated: false };
  expect(deriveHealthScores([{ category: 'SECURITY', severity: 'HIGH' }, { category: 'ERROR_HANDLING', severity: 'MEDIUM' }], coverage)).toEqual({
    overall: 97, security: 90, reliability: 96, maintainability: 100, codeQuality: 100,
    severityDistribution: { CRITICAL: 0, HIGH: 1, MEDIUM: 1, LOW: 0, INFO: 0 }, limited: true,
  });
  expect(deriveHealthScores([], { ...coverage, filesAnalyzed: 0 })).toBeNull();
  expect(deriveHealthScores(Array.from({ length: 500 }, () => ({ category: 'SECURITY', severity: 'HIGH' })), { ...coverage, findingsTruncated: true })?.security).toBe(0);
});

const v2 = { filesAnalyzed: 4, skippedFiles: 0, findingsTruncated: false, scoreVersion: 2, rulesEvaluated: 12 };
const finding = { category: 'CODE_QUALITY', severity: 'LOW', ruleId: 'javascript/no-console' } as const;

it('caps console noise while preserving the full severity distribution', () => {
  expect(deriveHealthScores([finding, finding, finding], v2)).toMatchObject({ codeQuality: 94, overall: 99, severityDistribution: { LOW: 3 } });
});
it('uses affected rule families and observed severity, not raw match count alone', () => {
  const matched = { ...finding, ruleId: 'javascript/no-boolean-ternary' };
  expect(deriveHealthScores([finding, matched], v2)?.codeQuality).toBe(89);
  expect(deriveHealthScores([{ ...matched, severity: 'MEDIUM' }], v2)?.codeQuality).toBeLessThan(deriveHealthScores([matched], v2)!.codeQuality);
});
it('limits the confidence ceiling on incomplete scans and never promotes unknown rule sets', () => {
  expect(deriveHealthScores([], v2)?.overall).toBe(100);
  expect(deriveHealthScores([], { ...v2, skippedFiles: 4 })?.overall).toBe(92);
  expect(deriveHealthScores([], { ...v2, findingsTruncated: true })?.overall).toBe(85);
  expect(deriveHealthScores([], { ...v2, rulesEvaluated: null })).toBeNull();
  expect(deriveHealthScores([], { ...v2, scoreVersion: 3 })).toBeNull();
  expect(deriveHealthScores([{ ...finding, ruleId: 'external/unknown' }], v2)).toBeNull();
  expect(deriveHealthScores([{ category:'MAINTAINABILITY',severity:'LOW',ruleId:'typescript/no-non-null-assertion' }], { ...v2, rulesEvaluated: 11 })).toBeNull();
});
it('does not retroactively apply the current rule set or new formula to a historical 99', () => {
  const original = { ...v2, filesAnalyzed: 1, rulesEvaluated: null, scoreVersion: 1 };
  expect(deriveHealthScores([finding], original)?.overall).toBe(99);
  expect(deriveHealthScores([finding], { ...original, scoreVersion: 2, rulesEvaluated: 12 })?.overall).toBe(98);
});
