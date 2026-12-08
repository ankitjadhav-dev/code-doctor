// @vitest-environment node
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { POST as review } from '@/app/api/v1/analyses/[analysisId]/explanations/route';
import { POST as remediation } from '@/app/api/v1/analyses/[analysisId]/findings/[findingId]/remediation/route';

const storage = vi.hoisted(() => ({ run: vi.fn(), finding: vi.fn(), reserve: vi.fn() }));
vi.mock('@/server/authorization', () => ({ requireWorkspace: async () => ({ organization: { id: 'org' } }) }));
vi.mock('@code-doctor/database', () => ({ db: {
  analysisRun: { findFirst: storage.run }, finding: { findFirst: storage.finding }, organization: { updateMany: storage.reserve },
} }));
vi.mock('@/lib/env', () => ({ env: {
  NEXT_PUBLIC_APP_URL: 'http://localhost:3000', GEMINI_API_KEY: 'test-only', GEMINI_MODEL: 'gemini-test',
} }));

const fact = { ruleId: 'javascript/no-console', severity: 'LOW' };
const fetcher = vi.fn<typeof fetch>();
function submit(kind: 'review' | 'remediation') {
  const origin = 'http://localhost:3000';
  const request = new Request(origin, { method: 'POST', headers: {
    origin, 'x-code-doctor-consent': kind === 'review' ? 'share-rule-counts' : 'share-finding-marker',
  } });
  const params = Promise.resolve({ analysisId: 'run', findingId: 'finding' });
  return kind === 'review' ? review(request, { params }) : remediation(request, { params });
}
beforeEach(() => {
  vi.useFakeTimers();
  vi.stubGlobal('fetch', fetcher.mockReset());
  vi.spyOn(console, 'warn').mockImplementation(() => {});
  storage.reserve.mockReset().mockResolvedValue({ count: 1 });
  storage.run.mockResolvedValue({ status: 'COMPLETED', findings: [fact, fact] });
  storage.finding.mockResolvedValue({ ...fact, evidence: [{ excerpt: 'console', filePath: 'private/location.jsx' }] });
});
afterEach(() => { vi.useRealTimers(); vi.unstubAllGlobals(); vi.restoreAllMocks(); });

describe.each(['review', 'remediation'] as const)('%s outage responses', kind => {
  it('reserves once across three attempts and returns only catalog guidance on exhaustion', async () => {
    fetcher.mockImplementation(async () => new Response(null, { status: 503 }));
    const pending = submit(kind);
    await vi.runAllTimersAsync();
    const response = await pending;
    expect(response.status).toBe(200);
    expect(response.headers.get('cache-control')).toBe('private, no-store');
    const result = await response.json();
    expect(result.source).toBe('builtin');
    if (kind === 'review') {
      expect(result.recommendations).toMatchObject([{ ...fact, count: 2 }]);
    } else {
      expect(result).toMatchObject({ findingId: 'finding', remediation: {
        ruleId: fact.ruleId, before: 'console', language: 'JavaScript', question: null,
      } });
    }
    expect(fetcher).toHaveBeenCalledTimes(3);
    const payloads = fetcher.mock.calls.map(([, init]) => String(init?.body));
    expect(new Set(payloads).size).toBe(1);
    expect(payloads[0]).not.toContain('private/location.jsx');
    expect(storage.reserve).toHaveBeenCalledTimes(1);
    expect(storage.reserve.mock.calls[0]![0].where.id).toBe('org');
  });
  it.each([
    [() => new Response(null, { status: 429 }), 429, 'AI_RATE_LIMIT'],
    [() => new Response(null, { status: 401 }), 503, 'AI_CONFIGURATION'],
    [() => Response.json({ promptFeedback: { blockReason: 'SAFETY' } }), 502, 'AI_BLOCKED'],
    [() => Response.json({ candidates: [{ finishReason: 'STOP', content: { parts: [{ text: '{}' }] } }] }), 502, 'AI_INVALID_REPLY'],
  ] as const)('does not mask provider errors as successful guidance (%s → %d)', async (reply, status, code) => {
    fetcher.mockResolvedValue(reply());
    const result = await submit(kind);
    expect(result.status).toBe(status);
    const body = await result.json();
    expect(body.code).toBe(code);
    expect(body).not.toHaveProperty('source');
    expect(fetcher).toHaveBeenCalledTimes(1);
    expect(storage.reserve).toHaveBeenCalledTimes(1);
  });
});
