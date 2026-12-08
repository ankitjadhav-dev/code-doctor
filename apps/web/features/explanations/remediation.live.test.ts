// @vitest-environment node
// Explicit provider smoke (up to three attempts). No database, user session, path or repository input.
import { expect, it } from 'vitest';
import { geminiProvider, ProviderFailure } from './gemini.server';
import { buildRemediation, type RemediationFact } from './remediation';

it.skipIf(process.env.CODE_DOCTOR_LIVE_REMEDIATION !== '1')('validates synthetic console-marker remediation with the configured Gemini model', async () => {
  if (!process.env.GEMINI_API_KEY) throw new Error('Configure the server key to opt in.');
  const provider = geminiProvider(process.env.GEMINI_API_KEY, process.env.GEMINI_MODEL || 'gemini-3.1-flash-lite');
  const fact: RemediationFact = {ruleId:'javascript/no-console',severity:'LOW',language:'JavaScript',marker:'console'};
  try {
    const choice = await provider.remediate(fact, new AbortController().signal);
    const result = buildRemediation(fact, choice);
    expect(result.before === 'console' && result.ruleId === fact.ruleId && result.checks.length >= 3).toBe(true);
  } catch (e) {
    throw new Error(e instanceof ProviderFailure ? 'Synthetic diagnostic: '+e.kind+'/'+e.reason : 'Synthetic contract validation failed');
  }
}, 55000);
