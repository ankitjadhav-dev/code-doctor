const weights = { CRITICAL: 40, HIGH: 20, MEDIUM: 8, LOW: 3, INFO: 0 } as const;
const dimensions = { SECURITY: 'security', MAINTAINABILITY: 'maintainability', ERROR_HANDLING: 'reliability', CODE_QUALITY: 'codeQuality' } as const;

export type ScanCoverage = { filesAnalyzed: number; skippedFiles: number; findingsTruncated: boolean; scoreVersion?: number; rulesEvaluated?: number | null };
export const CURRENT_SCORE_VERSION = 2;
export const scoringMethod = 'Version 1: each category starts at 100. Subtract the sum of severity weights (critical 40, high 20, medium 8, low 3, info 0) divided by the square root of analyzed files, rounding the deduction up. Stop at zero. Overall is the rounded mean of the four category scores. Scores describe retained findings in the scanned JS/TS sample, not repository-wide assurance.';

// Freeze this catalog with the v2 formula. A different rule universe needs a
// new version; historical scores should never depend on the current parser.
const v2RuleCategories: Readonly<Record<string, keyof typeof dimensions>> = Object.freeze({
  'javascript/no-debugger': 'CODE_QUALITY', 'javascript/no-console': 'CODE_QUALITY', 'javascript/no-boolean-ternary': 'CODE_QUALITY',
  'javascript/no-dynamic-eval': 'SECURITY', 'javascript/no-dynamic-function': 'SECURITY', 'javascript/no-string-timer': 'SECURITY',
  'javascript/no-empty-catch': 'ERROR_HANDLING', 'javascript/no-throw-literal': 'ERROR_HANDLING', 'javascript/no-duplicate-case': 'ERROR_HANDLING',
  'javascript/no-warning-comment': 'MAINTAINABILITY', 'typescript/no-non-null-assertion': 'MAINTAINABILITY', 'javascript/no-nested-ternary': 'MAINTAINABILITY',
});
const v2Method = 'Version 2: rate only the bounded JS/TS sample. For each category, subtract severity points (critical 40, high 20, medium 8, low 3, info 0) divided by the square root of parsed files, rounded up. Charge the low-priority console rule once per scan. Also subtract up to 12 points, proportional to the fraction of applicable category rules matched, rounded up. Each category has three rules except maintainability in JS-only samples (two). Clamp to 0–100. For incomplete scans, cap each category at 85 + floor(15 × parsed / eligible files), and at 85 if findings were truncated. This ceiling reflects missing evidence, not proven defects. Overall is the rounded four-category mean.';
export function getScoringMethod(version = 1) {
  return version === 1 ? scoringMethod : version === 2 ? v2Method : 'Unsupported scoring method; no score is shown.';
}

export function deriveHealthScores(findings: readonly { category: string; severity: keyof typeof weights; ruleId?: string }[], coverage: ScanCoverage) {
  if (!Number.isSafeInteger(coverage.filesAnalyzed) || coverage.filesAnalyzed < 1) return null;
  const version = coverage.scoreVersion ?? 1;
  if (version !== 1 && version !== 2) return null;
  if (version === 2 && (!(coverage.rulesEvaluated === 11 || coverage.rulesEvaluated === 12) ||
      !Number.isSafeInteger(coverage.skippedFiles) || coverage.skippedFiles < 0 || typeof coverage.findingsTruncated !== 'boolean')) return null;
  const severityDistribution = { CRITICAL: 0, HIGH: 0, MEDIUM: 0, LOW: 0, INFO: 0 };
  const scores = { security: 0, maintainability: 0, reliability: 0, codeQuality: 0 };
  const matched = { security: new Set<string>(), maintainability: new Set<string>(), reliability: new Set<string>(), codeQuality: new Set<string>() };
  for (const finding of findings) {
    severityDistribution[finding.severity]++;
    const dimension = dimensions[finding.category as keyof typeof dimensions];
    if (version === 2) {
      const id = finding.ruleId;
      if (!id || !Object.hasOwn(v2RuleCategories, id) || v2RuleCategories[id] !== finding.category ||
        (id === 'typescript/no-non-null-assertion' && coverage.rulesEvaluated === 11)) return null;
      if (id === 'javascript/no-console' && matched.codeQuality.has(id)) continue;
      matched[dimension].add(id);
    }
    if (dimension) scores[dimension] += weights[finding.severity];
  }
  const ceiling = version === 1 ? 100 : Math.min(coverage.findingsTruncated ? 85 : 100,
    85 + Math.floor(15 * coverage.filesAnalyzed / (coverage.filesAnalyzed + coverage.skippedFiles)));
  for (const key of Object.values(dimensions)) {
    const breadth = version === 1 ? 0 : Math.ceil(12 * matched[key].size / (key === 'maintainability' && coverage.rulesEvaluated === 11 ? 2 : 3));
    scores[key] = Math.min(ceiling, Math.max(0, 100 - Math.ceil(scores[key] / Math.sqrt(coverage.filesAnalyzed)) - breadth));
  }
  const overall = Math.round(Object.values(scores).reduce((sum, score) => sum + score, 0) / 4);
  return { overall, ...scores, severityDistribution, limited: coverage.skippedFiles > 0 || coverage.findingsTruncated };
}
