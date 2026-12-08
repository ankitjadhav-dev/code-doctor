// Only this catalog, never provider-authored prose or repository text, can reach a review.
type Guidance = { title: string; why: string; change: string; verify: string; example: string };

const catalog = {
  'javascript/no-debugger': {
    title: 'Debugger statement',
    why: 'A debugger statement can interrupt execution when debugging tools are attached.',
    change: 'Remove the statement and verify that normal control flow is unchanged.',
    verify: 'Reproduce the behavior with a debugger breakpoint instead of a checked-in statement.',
    example: 'function double(value: number) {\n  return value * 2;\n}',
  },
  'javascript/no-console': {
    title: 'Console call',
    why: 'Direct console calls can add noise or print data that was not intended for logs. The check does not establish that sensitive data was logged.',
    change: 'Remove temporary diagnostics or route necessary events through the project logger.',
    verify: 'Inspect the arguments and confirm the intended audience, log level, and retention policy.',
    example: 'logger.info({ event: "sync.finished", count });',
  },
  'javascript/no-empty-catch': {
    title: 'Empty catch block',
    why: 'An empty handler can hide a failure from callers, making an operation appear successful.',
    change: 'Implement an explicit fallback, or propagate the error with context.',
    verify: 'Exercise the error path and decide whether recovery or propagation is appropriate.',
    example: 'try {\n  await save();\n} catch (cause) {\n  throw new Error("Save failed", { cause });\n}',
  },
  'javascript/no-warning-comment': {
    title: 'Deferred work marker',
    why: 'A TODO or FIXME may describe work with no visible owner. The marker itself does not prove a defect.',
    change: 'Resolve the work or link the comment to a tracked issue with clear acceptance criteria.',
    verify: 'Check whether the comment is still relevant before opening or closing a work item.',
    example: '// Tracked in ISSUE-123: remove the compatibility path after migration.',
  },
  'javascript/no-dynamic-eval': {
    title: 'Dynamic evaluation',
    why: 'Evaluating text as code complicates review; risk depends on the input provenance and runtime context.',
    change: 'Replace string evaluation with a parser for data or explicit, supported operations.',
    verify: 'Identify the expected input format and trace where it originates. Do not assume external control.',
    example: 'const parsed = JSON.parse(text);\nconst settings = settingsSchema.parse(parsed);',
  },
  'javascript/no-dynamic-function': {
    title: 'Dynamic Function construction',
    why: 'Constructing a function from text moves behavior outside ordinary static review. It is not proof of an exploitable issue.',
    change: 'Use a declared function and pass values as parameters instead of constructing function bodies.',
    verify: 'List the supported behaviors, then test that a fixed implementation preserves them.',
    example: 'const scale = (value: number, factor: number) => value * factor;',
  },
  'javascript/no-throw-literal': {
    title: 'Thrown literal',
    why: 'A thrown literal typically lacks a stack and standard Error fields used by diagnostic tooling.',
    change: 'Throw an Error with a useful message. Preserve the original cause when wrapping a failure.',
    verify: 'Check how callers handle the thrown value before changing its type.',
    example: 'throw new Error("Configuration is missing");',
  },
  'typescript/no-non-null-assertion': {
    title: 'Non-null assertion',
    why: 'A postfix non-null assertion suppresses a type check; it does not check the value at runtime.',
    change: 'Narrow the value with an explicit guard or handle absence in the return type.',
    verify: 'Check the absent-value case and document any invariant before relying on it.',
    example: 'if (value == null) throw new Error("Expected a value");\nreturn value;',
  },
  'javascript/no-string-timer': {
    title: 'String passed to a timer',
    why: 'Browser timers can evaluate a string as code. Other runtimes may reject it; prefer an explicit callback.',
    change: 'Pass a callback and preserve the delay, argument values and cancellation behavior.',
    verify: 'Check the expected receiver and when argument values should be read.',
    example: 'setTimeout(() => refresh(), delay);',
  },
  'javascript/no-duplicate-case': {
    title: 'Repeated switch case',
    why: 'A repeated literal case cannot be selected directly after an earlier equal case. Intentional fall-through can still reach its body.',
    change: 'Remove a redundant label or combine branches while preserving any intended fall-through.',
    verify: 'Check which statements run for the duplicated value before altering the switch.',
    example: 'switch (mode) {\n  case "ready": return start();\n  default: return wait();\n}',
  },
  'javascript/no-nested-ternary': {
    title: 'Nested conditional expression',
    why: 'A conditional inside another result arm makes it harder to see which expression executes.',
    change: 'Separate decisions into explicit branches without changing their evaluation order.',
    verify: 'Exercise each condition, including a case where the inner condition should not run.',
    example: 'if (pending) return "pending";\nif (ready) return "ready";\nreturn "idle";',
  },
  'javascript/no-boolean-ternary': {
    title: 'Boolean-valued conditional',
    why: 'Selecting between true and false can obscure whether the intent is coercion or inversion.',
    change: 'Return an explicit Boolean conversion or its negation according to the original branches.',
    verify: 'Confirm the result for both truthy and falsy inputs; do not substitute a possibly non-boolean value.',
    example: 'return Boolean(value); // for value ? true : false',
  },
} satisfies Record<string, Guidance>;

export type RuleId = keyof typeof catalog;
export function guidanceFor(ruleId: string): Guidance | null {
  return Object.hasOwn(catalog, ruleId) ? catalog[ruleId as RuleId] : null;
}
type Severity = 'CRITICAL' | 'HIGH' | 'MEDIUM' | 'LOW' | 'INFO';
const priorities: Record<Severity, number> = { CRITICAL: 4, HIGH: 3, MEDIUM: 2, LOW: 1, INFO: 0 };
export type RuleFact = { ruleId: RuleId; count: number; severity: Severity };
function compareRuleFacts(a: RuleFact, b: RuleFact) {
  return priorities[b.severity] - priorities[a.severity] || b.count - a.count || a.ruleId.localeCompare(b.ruleId);
}
export function ruleFacts(findings: ReadonlyArray<{ ruleId: string; severity: Severity }>) {
  const facts = new Map<RuleId, RuleFact>();
  for (const row of findings) {
    if (!Object.hasOwn(catalog, row.ruleId)) continue;
    const ruleId = row.ruleId as RuleId;
    const fact = facts.get(ruleId) ?? { ruleId, count: 0, severity: row.severity };
    fact.count++;
    if (priorities[row.severity] > priorities[fact.severity]) fact.severity = row.severity;
    facts.set(ruleId, fact);
  }
  return [...facts.values()].sort(compareRuleFacts);
}

export type ReviewChoice = { ruleId: string; firstStep: 'change' | 'verify' };
export function buildReview(facts: RuleFact[], choices: ReviewChoice[]) {
  const remaining = new Map(facts.map((fact) => [fact.ruleId as string, fact]));
  if (!facts.length || choices.length !== facts.length) throw new Error('INVALID_PLAN');
  const recommendations = choices.map(({ ruleId, firstStep }) => {
    const fact = remaining.get(ruleId);
    if (!fact || !remaining.delete(ruleId)) throw new Error('INVALID_PLAN');
    const advice = catalog[fact.ruleId];
    return { ...fact, title: advice.title, why: advice.why, example: advice.example,
      first: advice[firstStep], then: advice[firstStep === 'change' ? 'verify' : 'change'] };
  });
  const count = facts.reduce((total, fact) => total + fact.count, 0);
  return {
    summary: `This review covers ${count} recorded finding${count === 1 ? '' : 's'} across ${facts.length} supported rule group${facts.length === 1 ? '' : 's'}. Start with ${recommendations[0]!.title.toLowerCase()}. The ranking does not change the scan or its scores.`,
    recommendations,
  };
}
export type Review = ReturnType<typeof buildReview>;

export function buildBuiltinReview(facts: RuleFact[]): Review {
  const choices = [...facts].sort(compareRuleFacts).map(({ ruleId }) => ({ ruleId, firstStep: 'verify' as const }));
  return buildReview(facts, choices);
}
