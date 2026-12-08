import { cleanup, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { FindingRemediation } from './finding-remediation';
const mocks = vi.hoisted(() => ({
  finding: vi.fn(), reserve: vi.fn(), remediate: vi.fn(), workspace: vi.fn(),
  env: { GEMINI_API_KEY: 'test-only', GEMINI_MODEL: 'gemini-test', NEXT_PUBLIC_APP_URL: 'http://localhost:3000' },
}));
vi.mock('@/lib/env', () => ({ env: mocks.env }));
vi.mock('@/server/authorization', () => ({ requireWorkspace: mocks.workspace }));
vi.mock('@code-doctor/database', () => ({ db: { finding: { findFirst: mocks.finding }, organization: { updateMany: mocks.reserve } } }));
vi.mock('./gemini.server', async (load) => ({
  ...await load<typeof import('./gemini.server')>(), geminiProvider: () => ({ remediate: mocks.remediate }),
}));
import { POST } from '@/app/api/v1/analyses/[analysisId]/findings/[findingId]/remediation/route';
const context = { params: Promise.resolve({ findingId: 'finding1', analysisId: 'run1' }) };
const origin = 'http://localhost:3000';
function post(scope = 'share-finding-marker', requestOrigin = origin) {
  return POST(new Request(origin, { method: 'POST', headers: { origin: requestOrigin, 'x-code-doctor-consent': scope } }), context);
}
beforeEach(() => {
  vi.resetAllMocks(); mocks.env.GEMINI_API_KEY = 'test-only';
  mocks.workspace.mockResolvedValue({ organization: { id: 'authorized-org' } });
  mocks.finding.mockResolvedValue({ ruleId: 'javascript/no-empty-catch', severity: 'MEDIUM', evidence: [{ excerpt: 'catch', filePath: 'private/hidden.ts' }] });
  mocks.reserve.mockResolvedValue({ count: 1 });
  mocks.remediate.mockResolvedValue({ ruleId: 'javascript/no-empty-catch', strategy: 'alternative', checks: ['boundary', 'regression'], question: 'Should callers handle the absence of a value?' });
  vi.stubGlobal('fetch', vi.fn((path: string, init: RequestInit) => {
    const headers = new Headers(init.headers); headers.set('origin', origin);
    return POST(new Request(new URL(path, origin), { ...init, headers }), context);
  }));
});
afterEach(() => { cleanup(); vi.unstubAllGlobals(); });
it('requires separate finding-specific consent, then shows unverified bounded help', async () => {
  const user = userEvent.setup();
  render(<FindingRemediation configured analysisId="run1" findingId="finding1" />);
  expect(fetch).not.toHaveBeenCalled();
  await user.click(screen.getByRole('button', { name: 'Explore a Gemini suggestion' }));
  const go = screen.getByRole('button', { name: 'Request suggestion' });
  expect(go).toBeDisabled();
  await user.click(screen.getByRole('checkbox'));
  expect(fetch).not.toHaveBeenCalled();
  await user.click(go);
  expect(await screen.findByText(/AI-assisted suggestion · unverified/)).toBeVisible();
  expect(screen.getByRole('heading', { name: /Gemini AI-assisted suggestion/ })).toBeVisible();
  expect(screen.getByText('Should callers handle the absence of a value?')).toBeVisible();
  expect(screen.queryByText('Built-in remediation guidance')).not.toBeInTheDocument();
  expect(screen.getByText(/After · illustrative pattern/)).toBeVisible();
  expect(screen.getByText('catch')).toBeVisible();
  expect(mocks.remediate.mock.calls[0]?.[0]).toEqual({ ruleId: 'javascript/no-empty-catch', severity: 'MEDIUM', marker: 'catch', language: 'TypeScript' });
  expect(mocks.finding.mock.calls[0]?.[0]).toMatchObject({
    where: { id: 'finding1', analysisRunId: 'run1', analysisRun: { organizationId: 'authorized-org', status: 'COMPLETED' } },
    select: { evidence: { where: { excerpt: { in: expect.arrayContaining(['catch']) } }, take: 1 } },
  });
});
it('blocks aggregate-only consent, foreign origins, unauthenticated and foreign findings', async () => {
  expect((await post('share-rule-counts')).status).toBe(403);
  expect((await post('share-finding-marker', 'https://other.test')).status).toBe(403);
  expect(mocks.workspace).not.toHaveBeenCalled();
  mocks.workspace.mockRejectedValueOnce(new Error('no session'));
  expect((await post()).status).toBe(401);
  expect(mocks.finding).not.toHaveBeenCalled();
  mocks.finding.mockResolvedValueOnce(null);
  expect((await post()).status).toBe(404);
  expect(mocks.remediate).not.toHaveBeenCalled();
});
it('never requests AI without safe evidence, provider configuration, or a workspace budget slot', async () => {
  mocks.finding.mockResolvedValueOnce({ ruleId: 'javascript/no-empty-catch', severity: 'MEDIUM', evidence: [] });
  expect((await post()).status).toBe(409);
  mocks.env.GEMINI_API_KEY = '';
  expect((await post()).status).toBe(503);
  expect(mocks.reserve).not.toHaveBeenCalled();
  mocks.env.GEMINI_API_KEY = 'test-only';
  mocks.reserve.mockResolvedValueOnce({ count: 0 });
  expect((await post()).status).toBe(429);
  expect(mocks.remediate).not.toHaveBeenCalled();
});
it('does not show a request action when Gemini is off', () => {
  render(<FindingRemediation configured={false} analysisId="run1" findingId="finding1" />);
  expect(screen.queryByRole('button')).not.toBeInTheDocument();
  expect(fetch).not.toHaveBeenCalled();
});
