// @vitest-environment node
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { geminiProvider } from './gemini.server';
import { ruleFacts } from './guidance';
import { projectRemediation } from './remediation';

const provider = geminiProvider('mock-not-a-key', 'gemini-test');
const rule = 'javascript/no-console';
const choices = [{ ruleId: rule, firstStep: 'verify' }];
const facts = ruleFacts([{ ruleId: rule, severity: 'LOW' }]);
const fact = projectRemediation({ ruleId: rule, severity: 'LOW', evidence: [{ excerpt: 'console', filePath: 'private.ts' }] })!;
function candidate(body: unknown) {
  return Response.json({ candidates: [{ finishReason: 'STOP', content: { parts: [{ text: JSON.stringify(body) }] } }] });
}
const signal = () => new AbortController().signal;
beforeEach(() => {
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
  vi.spyOn(console, 'warn').mockImplementation(() => {});
  vi.spyOn(Math, 'random').mockReturnValue(0.5);
});
afterEach(() => { vi.unstubAllGlobals(); vi.restoreAllMocks(); vi.useRealTimers(); });

describe('bounded Gemini retries', () => {
  it('reuses the request and shared deadline; waits with exponential jitter; never logs prompt, body or key', async () => {
    const deadline = vi.spyOn(AbortSignal, 'timeout');
    const cancel = vi.fn();
    const makeFailure = (status: number) => new Response(new ReadableStream({ cancel }), { status });
    const fetcher = vi.fn<typeof fetch>().mockResolvedValueOnce(makeFailure(502)).mockResolvedValueOnce(makeFailure(503))
      .mockResolvedValueOnce(candidate({ recommendations: choices }));
    vi.stubGlobal('fetch', fetcher);
    const output = provider.plan(facts, signal());
    await vi.advanceTimersByTimeAsync(1099);
    expect(fetcher).toHaveBeenCalledTimes(1);
    await vi.advanceTimersByTimeAsync(1);
    expect(fetcher).toHaveBeenCalledTimes(2);
    await vi.advanceTimersByTimeAsync(2099);
    expect(fetcher).toHaveBeenCalledTimes(2);
    await vi.advanceTimersByTimeAsync(1);
    await expect(output).resolves.toEqual(choices);
    expect(fetcher).toHaveBeenCalledTimes(3);
    expect(cancel).toHaveBeenCalledTimes(2);
    expect(deadline.mock.calls).toEqual([[45000]]);
    expect(new Set(fetcher.mock.calls.map(([, init]) => init?.signal)).size).toBe(1);
    expect(new Set(fetcher.mock.calls.map(([, init]) => init?.body)).size).toBe(1);
    expect(vi.mocked(console.warn).mock.calls).toEqual([
      ['[Code Doctor: Gemini HTTP]', { status: 502, model: 'gemini-test', attempt: 1 }],
      ['[Code Doctor: Gemini HTTP]', { status: 503, model: 'gemini-test', attempt: 2 }],
    ]);
  });
  it('returns a validated plan on HTTP 503 then 200 with exactly two attempts', async () => {
    const fetcher = vi.fn().mockResolvedValueOnce(new Response(null, { status: 503 }))
      .mockResolvedValueOnce(candidate({ recommendations: choices }));
    vi.stubGlobal('fetch', fetcher);
    const result = provider.plan(facts, signal());
    await vi.advanceTimersByTimeAsync(1100);
    await expect(result).resolves.toEqual(choices);
    await vi.runAllTimersAsync();
    expect(fetcher).toHaveBeenCalledTimes(2);
  });
  it('allows a slow first attempt but aborts the second at 45 seconds from the original request', async () => {
    // Node implements AbortSignal.timeout on its internal clock, not Vitest's clock.
    // Schedule its actual delay on the test clock; the test does not manually abort a controller.
    const deadline = vi.spyOn(AbortSignal, 'timeout').mockImplementation(ms => {
      const ctrl = new AbortController();
      setTimeout(() => ctrl.abort(new DOMException('Deadline exceeded', 'TimeoutError')), ms);
      return ctrl.signal;
    });
    const fetcher = vi.fn<typeof fetch>()
      .mockImplementationOnce(() => new Promise(resolve => setTimeout(() => resolve(new Response(null, { status: 503 })), 42000)))
      .mockImplementationOnce((_url, init) => new Promise<Response>((_resolve, reject) => {
        init!.signal!.addEventListener('abort', () => reject(init!.signal!.reason), { once: true });
      }));
    vi.stubGlobal('fetch', fetcher);
    const result = expect(provider.plan(facts, signal())).rejects.toMatchObject({ kind: 'timeout' });
    await vi.advanceTimersByTimeAsync(42000);
    expect(fetcher).toHaveBeenCalledTimes(1);
    await vi.advanceTimersByTimeAsync(1100);
    expect(fetcher).toHaveBeenCalledTimes(2);
    const secondSignal = fetcher.mock.calls[1]![1]!.signal!;
    await vi.advanceTimersByTimeAsync(1899);
    expect(secondSignal.aborted).toBe(false);
    await vi.advanceTimersByTimeAsync(1);
    await result;
    expect(secondSignal.aborted).toBe(true);
    expect(fetcher).toHaveBeenCalledTimes(2);
    expect(deadline.mock.calls).toEqual([[45000]]);
  });
  it('stops remediation after exactly three transient HTTP failures and returns the final status', async () => {
    const fetcher = vi.fn().mockImplementation(() => new Response('private upstream detail', { status: 504 }));
    vi.stubGlobal('fetch', fetcher);
    const result = expect(provider.remediate(fact, signal())).rejects.toMatchObject({ kind: 'unavailable', reason: 'upstream', httpStatus: 504 });
    await vi.runAllTimersAsync();
    await result;
    expect(fetcher).toHaveBeenCalledTimes(3);
    expect(vi.getTimerCount()).toBe(0);
  });
  it.each([400, 401, 402, 403, 404, 408, 418, 429, 500, 501])('never retries HTTP %d', async status => {
    const fetcher = vi.fn().mockResolvedValue(new Response(null, { status }));
    vi.stubGlobal('fetch', fetcher);
    await expect(provider.plan(facts, signal())).rejects.toMatchObject({ kind: status === 429 ? 'limited' : 'unavailable', httpStatus: status });
    expect(fetcher).toHaveBeenCalledTimes(1);
  });
  it('does not retry ambiguous transport errors', async () => {
    const fetcher = vi.fn().mockRejectedValue(new Error('private transport message'));
    vi.stubGlobal('fetch', fetcher);
    await expect(provider.plan(facts, signal())).rejects.toMatchObject({ kind: 'unavailable', reason: 'network', httpStatus: undefined });
    expect(fetcher).toHaveBeenCalledTimes(1);
    expect(console.warn).not.toHaveBeenCalled();
  });
  it('does not retry malformed output even after an initial transient gateway failure', async () => {
    const fetcher = vi.fn().mockResolvedValueOnce(new Response(null, {status: 502})).mockResolvedValueOnce(new Response('{'));
    vi.stubGlobal('fetch', fetcher);
    const result = expect(provider.plan(facts, signal())).rejects.toMatchObject({ reason: 'envelope' });
    await vi.runAllTimersAsync();
    await result;
    expect(fetcher).toHaveBeenCalledTimes(2);
  });
  it.each(['timeout', 'cancelled'] as const)('honors %s during backoff, with no further attempt or lingering timer', async kind => {
    const req = new AbortController(), deadline = new AbortController();
    vi.spyOn(AbortSignal, 'timeout').mockReturnValue(deadline.signal);
    const fetcher = vi.fn().mockResolvedValue(new Response(null, { status: 503 }));
    vi.stubGlobal('fetch', fetcher);
    const result = expect(provider.plan(facts, req.signal)).rejects.toMatchObject({ kind });
    await vi.advanceTimersByTimeAsync(1);
    expect(vi.getTimerCount()).toBe(1);
    (kind === 'timeout' ? deadline : req).abort();
    await result;
    expect(vi.getTimerCount()).toBe(0);
    expect(fetcher).toHaveBeenCalledTimes(1);
  });
});
