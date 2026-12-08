import { z } from 'zod';
import { guidanceFor, type RuleId } from './guidance';

type Recipe = { tokens: readonly string[]; alternate: string; example: string | null };
const recipes = {
  'javascript/no-console': { tokens: ['console'], alternate: 'Remove temporary output after checking that its arguments have no required side effects.', example: 'const result = compute();\nreturn result;' },
  'javascript/no-debugger': { tokens: ['debugger'], alternate: 'Use an editor breakpoint at the same location during debugging.', example: null },
  'javascript/no-empty-catch': { tokens: ['catch'], alternate: 'Use an explicit recovery result if callers can handle the absence of a value.', example: 'try { return await load(); }\ncatch { return { ok: false }; }' },
  'javascript/no-warning-comment': { tokens: ['TODO', 'FIXME'], alternate: 'Remove the marker if the referenced work has already been completed.', example: null },
  'javascript/no-dynamic-eval': { tokens: ['eval'], alternate: 'If input selects an operation rather than representing data, use a fixed set of supported actions.', example: 'if (operation === "double") return value * 2;\nthrow new Error("Unknown operation");' },
  'javascript/no-dynamic-function': { tokens: ['Function'], alternate: 'If behavior varies by configuration, select an explicitly declared operation instead.', example: 'const operations = new Map([["double", n => n * 2]]);\nconst apply = operations.get(name);\nif (!apply) throw new Error("Unknown operation");\nreturn apply(value);' },
  'javascript/no-throw-literal': { tokens: ['throw'], alternate: 'If consumers use a domain-specific error code, preserve it on an Error instance.', example: 'throw Object.assign(new Error("Invalid input"), { code: "INVALID_INPUT" });' },
  'typescript/no-non-null-assertion': { tokens: ['!'], alternate: 'Represent the missing case explicitly when absence is a valid result.', example: 'if (value == null) return null;\nreturn format(value);' },
  'javascript/no-string-timer': { tokens: ['setTimeout', 'setInterval'], alternate: 'Pass a named callback rather than compiling a string; preserve its receiver if needed.', example: 'const tick = () => refresh();\nsetTimeout(tick, delay);' },
  'javascript/no-duplicate-case': { tokens: ['case'], alternate: 'Check whether the second label was intended to match another value; confirm the intended cases before editing.', example: null },
  'javascript/no-nested-ternary': { tokens: ['?'], alternate: 'Extract the inner decision into a named function, calling it only from the original branch.', example: 'const readyState = () => ready ? "ready" : "idle";\nreturn pending ? "pending" : readyState();' },
  'javascript/no-boolean-ternary': { tokens: ['?'], alternate: 'For a reversed boolean pair, use logical negation without changing the input evaluation count.', example: 'return !value; // for value ? false : true' },
} satisfies Record<RuleId, Recipe>;

export const canonicalTokens = [...new Set(Object.values(recipes).flatMap(r => r.tokens))];
const checks = {
  intent: 'Confirm the intended behavior with the owner or an existing test.',
  semantics: 'Compare evaluation order, side effects and return values before adopting the example.',
  boundary: 'Include a missing, unexpected or falsy input in a local verification test where relevant.',
  regression: 'Add a focused regression assertion and review the resulting diff manually.',
} as const;
type FindingProjection = { ruleId: string; severity: string; evidence: { excerpt: string | null; filePath: string }[] };

export function projectRemediation(finding: FindingProjection) {
  const ruleId = finding.ruleId as RuleId;
  if (!Object.hasOwn(recipes, ruleId) || !/^(?:CRITICAL|HIGH|MEDIUM|LOW|INFO)$/.test(finding.severity)) return null;
  const recipe: Recipe = recipes[ruleId];
  const row = finding.evidence[0];
  if (!row) return null;
  // Rebuild from our own constants. Never truncate, redact-and-forward, or transmit
  // unknown excerpts (including legacy records), identifiers, paths or comments.
  const marker = recipe.tokens.find(value => value === row.excerpt);
  const extension = row.filePath.slice(-8).toLowerCase();
  const language = /\.(?:[cm]?ts|tsx)$/.test(extension) ? 'TypeScript' :
    /\.(?:[cm]?js|jsx)$/.test(extension) ? 'JavaScript' : null;
  if (!marker || !language) return null;
  return { ruleId, severity: finding.severity, marker, language };
}
export type RemediationFact = NonNullable<ReturnType<typeof projectRemediation>>;

export const remediationChoice = z.object({
  ruleId: z.string().min(1).max(80),
  strategy: z.enum(['primary', 'alternative']),
  // Validate the bounded string here; only a grounded open question is later displayed.
  question: z.string().max(240),
  checks: z.array(z.enum(['intent', 'semantics', 'boundary', 'regression'])).min(2).max(3)
    .refine(list => new Set(list).size === list.length),
}).strict();
export type RemediationChoice = z.infer<typeof remediationChoice>;

// The wire format is a *selection*, not a model-authored array. Gemini's
// structured-output subset doesn't enforce uniqueItems. Every selectable plan
// expands to two or three distinct catalog checks in a meaningful order.
const checkPlans = {
  'intent-regression': ['intent','regression'],
  'semantics-regression': ['semantics','regression'],
  'boundary-regression': ['boundary','regression'],
  'intent-semantics': ['intent','semantics'],
  'intent-semantics-regression': ['intent','semantics','regression'],
  'intent-boundary-regression': ['intent','boundary','regression'],
  'semantics-boundary-regression': ['semantics','boundary','regression'],
} as const;
const planIds = Object.keys(checkPlans) as [keyof typeof checkPlans, ...(keyof typeof checkPlans)[]];
const strategies = ['primary','alternative'] as const;
const maxQuestionLength = 240;
const wireChoice = z.object({ ruleId: z.string().min(1).max(80), strategy:z.enum(strategies),
  question:z.string().max(maxQuestionLength), checkPlan:z.enum(planIds) }).strict();
export function remediationSchema(ruleId: RuleId) {
  return { type: 'object', additionalProperties:false, required:['ruleId','strategy','question','checkPlan'],
    properties: { ruleId:{type:'string',enum:[ruleId]}, strategy:{type:'string',enum:strategies},
      question:{type:'string',maxLength:maxQuestionLength,description:'One short review question (under 160 characters), or an empty string.'},
      checkPlan:{type:'string',enum:planIds,description:'One ordered verification checklist. Each word is a catalog check.'} } };
}
export function decodeRemediation(raw: unknown, ruleId: RuleId) {
  const parsed = wireChoice.safeParse(raw);
  if (!parsed.success) return {error:'schema'} as const;
  if (parsed.data.ruleId !== ruleId) return {error:'binding'} as const;
  const {checkPlan,...choice} = parsed.data;
  // Retain the independent domain validation. Never truncate or de-duplicate
  // an invalid answer, repair malformed JSON, or silently choose a default.
  const domain = remediationChoice.safeParse({...choice, checks:checkPlans[checkPlan]});
  return domain.success ? {value:domain.data} as const : {error:'schema'} as const;
}

export function remediationOptions(fact: RemediationFact) {
  const advice = guidanceFor(fact.ruleId)!;
  return { primary: advice.change, alternative: recipes[fact.ruleId].alternate };
}
export function buildRemediation(fact: RemediationFact, raw: unknown) {
  const choice = remediationChoice.parse(raw);
  if (choice.ruleId !== fact.ruleId) throw new Error('UNGROUNDED_REMEDIATION');
  const advice = guidanceFor(fact.ruleId)!;
  const example = choice.strategy === 'primary' ? advice.example : recipes[fact.ruleId].example;
  // Free text is allowed only as an open question using vocabulary from this rule's
  // own vetted guidance. Drop unrelated concepts or invented names, not just URLs.
  const words = (text: string) => text.toLowerCase().match(/[a-z]+/g) ?? [];
  const ruleWords = new Set(words([advice.title, advice.why, advice.change, advice.verify, recipes[fact.ruleId].alternate].join(' ')));
  const vocabulary = new Set([...ruleWords, ...words('Which What How When Does Is Should Could Can Would Will Do the this a an and or of as at to if in for from before after with without it be is are was were need must not we should need changing change verify consider expected value values existing behavior preserved checked first')]);
  const terms = words(choice.question);
  const openQuestion = choice.question.length <= 160 &&
    /^(?:Which|What|How|When|Does|Is|Should|Could|Can|Would|Will|Do) [a-zA-Z ,’'-]+\?$/.test(choice.question);
  const grounded = openQuestion && terms.every(t => vocabulary.has(t)) && terms.some(t => t.length > 3 && ruleWords.has(t));
  return { ruleId: fact.ruleId, before: fact.marker, language: fact.language, why: advice.why,
    suggestion: remediationOptions(fact)[choice.strategy], question: grounded ? choice.question : null,
    // Keep the recurring timer if that is the actual marker. Never suggest switching to one-shot by accident.
    example: fact.marker === 'setInterval' && example ? example.replace('setTimeout(', 'setInterval(') : example,
    checks: [advice.verify, ...choice.checks.map(key => checks[key])],
  };
}
export type Remediation = ReturnType<typeof buildRemediation>;

export function buildBuiltinRemediation(fact: RemediationFact): Remediation {
  return buildRemediation(fact, {
    ruleId: fact.ruleId,
    strategy: 'primary',
    question: '',
    checks: checkPlans['intent-regression'],
  });
}
