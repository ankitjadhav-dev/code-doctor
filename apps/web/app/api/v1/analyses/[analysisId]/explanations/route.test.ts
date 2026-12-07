// @vitest-environment node
import { beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({
  workspace: vi.fn(), run: vi.fn(), reserve: vi.fn(), plan: vi.fn(),
  env: { GEMINI_API_KEY: 'mock', GEMINI_MODEL: 'gemini-test', NEXT_PUBLIC_APP_URL: 'http://localhost:3000' },
}));
vi.mock('@/lib/env', () => ({ env: mocks.env }));
vi.mock('@/server/authorization', () => ({ requireWorkspace: mocks.workspace }));
vi.mock('@code-doctor/database', () => ({ db: { analysisRun: { findFirst: mocks.run }, organization: { updateMany: mocks.reserve } } }));
vi.mock('@/features/explanations/gemini.server', async (original) => ({
  ...await original<typeof import('@/features/explanations/gemini.server')>(), geminiProvider: () => ({ plan: mocks.plan }),
}));
import { POST } from './route';

function post(origin = 'http://localhost:3000', consent = 'share-rule-counts') {
  return POST(new Request('http://localhost:3000/', { method: 'POST', headers: { origin, 'x-code-doctor-consent': consent } }), { params: Promise.resolve({ analysisId: 'run' }) });
}
beforeEach(() => {
  vi.resetAllMocks();
  mocks.env.GEMINI_API_KEY = 'mock';
  mocks.workspace.mockResolvedValue({ organization: { id: 'current-org' } });
  mocks.run.mockResolvedValue({ status: 'COMPLETED', findings: [{ ruleId: 'javascript/no-console', severity: 'LOW' }] });
  mocks.reserve.mockResolvedValue({ count: 1 });
  mocks.plan.mockResolvedValue([{ ruleId: 'javascript/no-console', firstStep: 'verify' }]);
});
describe('optional explanation endpoint', () => {
  it('requires same-origin explicit consent before any provider call', async () => {
    expect((await post('http://other.test')).status).toBe(403);
    expect((await post(undefined, '')).status).toBe(403);
    expect(mocks.run).not.toHaveBeenCalled();
    expect(mocks.plan).not.toHaveBeenCalled();
  });
  it('scopes run reads by authenticated workspace and cannot forward foreign findings', async () => {
    mocks.run.mockResolvedValue(null);
    expect((await post()).status).toBe(404);
    expect(mocks.run.mock.calls[0]?.[0].where).toEqual({ id: 'run', organizationId: 'current-org' });
    expect(mocks.plan).not.toHaveBeenCalled();
  });
  it('requires completion and configured credentials', async () => {
    mocks.run.mockResolvedValueOnce({ status: 'RUNNING', findings: [] });
    expect((await post()).status).toBe(409);
    mocks.env.GEMINI_API_KEY = '';
    expect((await post()).status).toBe(503);
    expect(mocks.reserve).not.toHaveBeenCalled();
    expect(mocks.plan).not.toHaveBeenCalled();
  });
  it('reserves one workspace budget slot before sending and rejects a concurrent request', async () => {
    mocks.reserve.mockResolvedValueOnce({ count: 0 });
    expect((await post()).status).toBe(429);
    expect(mocks.plan).not.toHaveBeenCalled();
    expect(mocks.reserve.mock.calls[0]?.[0]).toMatchObject({ where: { id: 'current-org', OR: [{ explanationsRequestedAt: null }, { explanationsRequestedAt: { lte: expect.any(Date) } }] } });
    const response = await post();
    expect(response.status).toBe(200);
    expect(response.headers.get('cache-control')).toBe('private, no-store');
    expect((await response.json()).recommendations[0].ruleId).toBe('javascript/no-console');
  });
  it('rejects fabricated rule output instead of returning an ungrounded review', async () => {
    mocks.plan.mockResolvedValue([{ ruleId: 'fabricated', firstStep: 'verify' }]);
    expect((await post()).status).toBe(503);
  });
});
