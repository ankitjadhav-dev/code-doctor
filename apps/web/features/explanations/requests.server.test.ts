// @vitest-environment node
import { describe, expect, it, vi } from 'vitest';
vi.mock('@/lib/env', () => ({ env: { NEXT_PUBLIC_APP_URL: 'http://localhost:3000' } }));
vi.mock('@code-doctor/database', () => ({ db: {} }));
import { ProviderFailure } from './gemini.server';
import { consented, reviewFailure } from './requests.server';

const origin = 'http://localhost:3000';
const scope = 'share-rule-counts';
function post(body: BodyInit | null, extra: Record<string, string> = {}) {
  const init: RequestInit & { duplex: 'half' } = { method: 'POST', duplex: 'half', body,
    headers: { origin, 'x-code-doctor-consent': scope, ...extra } };
  return new Request(origin + '/api/review', init);
}
describe('consent on adapted POST requests', () => {
  it('accepts an empty POST even when Next exposes a non-null zero-byte stream', async () => {
    const req = post(new ReadableStream({ start(c) { c.enqueue(new Uint8Array()); c.close(); } }), { 'content-length': '0' });
    expect(req.body).not.toBeNull();
    await expect(consented(req, scope)).resolves.toBe(true);
    await expect(consented(post(null), scope)).resolves.toBe(true);
  });
  it('rejects actual payloads including falsely declared zero length', async () => {
    for (const req of [post('source'), post('source', {'content-length':'0'}), post(null, {'content-length':'10'})])
      await expect(consented(req, scope)).resolves.toBe(false);
  });
  it('fails closed for missing/foreign origins or consent for a different transmission', async () => {
    const invalid: Record<string,string>[] = [{origin:''},{origin:'http://localhost:3001'},{origin:'https://elsewhere.example'},{'x-code-doctor-consent':'share-finding-marker'},{'x-code-doctor-consent':''}];
    for (const hdr of invalid) await expect(consented(post(null, hdr),scope)).resolves.toBe(false);
  });
  it('does not wait indefinitely on a slow request stream', async () => {
    vi.useFakeTimers();
    try {
      const result = consented(post(new ReadableStream()),scope);
      await vi.advanceTimersByTimeAsync(1600);
      await expect(result).resolves.toBe(false);
    } finally { vi.useRealTimers(); }
  });
});

describe('safe review diagnostics', () => {
  it.each([
    [new ProviderFailure('limited'), 429, 'AI_RATE_LIMIT', true],
    [new ProviderFailure('timeout'), 504, 'AI_TIMEOUT', true],
    [new ProviderFailure('cancelled'), 408, 'AI_CANCELLED', false],
    [new ProviderFailure('unavailable', 'access'), 503, 'AI_CONFIGURATION', false],
    [new ProviderFailure('unavailable', 'blocked'), 502, 'AI_BLOCKED', false],
    [new ProviderFailure('unavailable', 'token_limit'), 502, 'AI_OUTPUT_LIMIT', true],
    [new ProviderFailure('unavailable', 'schema'), 502, 'AI_INVALID_REPLY', true],
    [new ProviderFailure('unavailable', 'binding'), 502, 'AI_RULE_MISMATCH', true],
    [new ProviderFailure('unavailable', 'upstream'), 503, 'AI_UNAVAILABLE', true],
    [new Error(), 503, 'REVIEW_UNAVAILABLE', false],
  ] as const)('returns only an allowlisted diagnostic: %s', async (error, status, code, retry) => {
    vi.stubEnv('NODE_ENV', 'development');
    const log = vi.spyOn(console, 'warn').mockImplementation(() => {});
    try {
      error.name = error.message = 'untrusted-provider-text';
      const response = reviewFailure(error);
      expect(response.status).toBe(status);
      expect(response.headers.get('retry-after')).toBe(retry ? '60' : null);
      expect(response.headers.get('cache-control')).toBe('private, no-store');
      const body = await response.json();
      expect(body).toEqual({ code, message: expect.stringContaining('deterministic report is unchanged') });
      expect(body.message).not.toContain(error.message);
      expect(log.mock.calls).toEqual([['[Code Doctor: review]', {
        code, status,
        kind: error instanceof ProviderFailure ? error.kind : 'unknown',
        reason: error instanceof ProviderFailure ? error.reason : 'unknown',
      }]]);
    } finally { log.mockRestore(); vi.unstubAllEnvs(); }
  });
});
