import { describe, expect, it } from 'vitest';
import { buildBuiltinReview, guidanceFor, ruleFacts, type RuleFact } from './guidance';
import { buildBuiltinRemediation, projectRemediation } from './remediation';

describe('built-in rule guidance', () => {
  it('prioritizes by recorded severity, count, then rule ID without mutating the facts', () => {
    const facts: RuleFact[] = [
      { ruleId: 'javascript/no-console', severity: 'INFO', count: 8 },
      { ruleId: 'javascript/no-throw-literal', severity: 'MEDIUM', count: 1 },
      { ruleId: 'javascript/no-empty-catch', severity: 'MEDIUM', count: 2 },
      { ruleId: 'javascript/no-duplicate-case', severity: 'MEDIUM', count: 1 },
      { ruleId: 'javascript/no-dynamic-eval', severity: 'HIGH', count: 1 },
    ];
    const original = facts.slice();
    const review = buildBuiltinReview(facts);
    expect(review.recommendations.map(r => r.ruleId)).toEqual([
      'javascript/no-dynamic-eval', 'javascript/no-empty-catch', 'javascript/no-duplicate-case',
      'javascript/no-throw-literal', 'javascript/no-console',
    ]);
    expect(buildBuiltinReview([...facts].reverse())).toEqual(review);
    expect(facts).toEqual(original);
    expect(review.summary).toContain('13 recorded findings across 5 supported rule groups');
    for (const rec of review.recommendations) {
      const advice = guidanceFor(rec.ruleId)!;
      expect(rec.first).toBe(advice.verify);
      expect(rec.then).toBe(advice.change);
      expect(rec.example).toBe(advice.example);
    }
  });

  it('does not invent a plan for unsupported findings', () => {
    expect(() => buildBuiltinReview(ruleFacts([{ ruleId: 'unknown', severity: 'HIGH' }]))).toThrow('INVALID_PLAN');
  });

  it('binds remediation to the canonical marker and gives a local checklist, not a repository patch', () => {
    const fact = projectRemediation({ ruleId: 'javascript/no-string-timer', severity: 'MEDIUM',
      evidence: [{ filePath: 'private/internal/loop.ts', excerpt: 'setInterval' }] })!;
    const advice = guidanceFor(fact.ruleId)!;
    const result = buildBuiltinRemediation(fact);
    expect(result).toEqual({
      ruleId: fact.ruleId, before: 'setInterval', language: 'TypeScript', why: advice.why,
      suggestion: advice.change, question: null, example: 'setInterval(() => refresh(), delay);',
      checks: [advice.verify, 'Confirm the intended behavior with the owner or an existing test.',
        'Add a focused regression assertion and review the resulting diff manually.'],
    });
  });
});
