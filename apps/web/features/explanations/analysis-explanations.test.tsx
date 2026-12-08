import { cleanup, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { AnalysisExplanations } from './analysis-explanations';

const mocks = vi.hoisted(() => ({
  run: vi.fn(), reserve: vi.fn(), plan: vi.fn(),
  env: { GEMINI_API_KEY: 'test-only', GEMINI_MODEL: 'gemini-test', NEXT_PUBLIC_APP_URL: 'http://localhost:3000' },
}));
vi.mock('@/lib/env', () => ({ env: mocks.env }));
vi.mock('@/server/authorization', () => ({ requireWorkspace: async () => ({ organization: { id: 'my-org' } }) }));
vi.mock('@code-doctor/database', () => ({ db: { analysisRun: { findFirst: mocks.run }, organization: { updateMany: mocks.reserve } } }));
vi.mock('./gemini.server', async (original) => ({
  ...await original<typeof import('./gemini.server')>(), geminiProvider: () => ({ plan: mocks.plan }),
}));
import { POST } from '@/app/api/v1/analyses/[analysisId]/explanations/route';

// Exercise the actual component -> Request -> route -> guidance -> component contract.
beforeEach(() => {
  vi.resetAllMocks();
  vi.stubGlobal('fetch', vi.fn(async (path: string, init: RequestInit) => {
    const headers = new Headers(init.headers);
    headers.set('origin', mocks.env.NEXT_PUBLIC_APP_URL);
    return POST(new Request(new URL(path, mocks.env.NEXT_PUBLIC_APP_URL), { ...init, headers }), {
      params: Promise.resolve({ analysisId: 'run' }),
    });
  }));
});
afterEach(() => { cleanup(); vi.unstubAllGlobals(); });

it('never offers a paid request when the provider is unconfigured', () => {
  render(<AnalysisExplanations analysisId="run" configured={false} />);
  expect(screen.getByText(/AI is off/)).toBeVisible();
  expect(screen.queryByRole('checkbox')).not.toBeInTheDocument();
  expect(screen.queryByRole('button')).not.toBeInTheDocument();
  expect(fetch).not.toHaveBeenCalled();
});

it('requires opt-in, sends no source to the provider and renders the verified response', async () => {
  mocks.run.mockResolvedValue({ status: 'COMPLETED', findings: [
    { ruleId: 'javascript/no-console', severity: 'LOW', evidence: [{ filePath: 'private.ts', excerpt: 'sensitive fixture' }] },
  ] });
  mocks.reserve.mockResolvedValue({ count: 1 });
  mocks.plan.mockResolvedValue([{ ruleId: 'javascript/no-console', firstStep: 'verify' }]);
  const user = userEvent.setup();
  render(<AnalysisExplanations analysisId="run" configured />);
  const button = screen.getByRole('button', { name: 'Generate review plan' });
  expect(button).toBeDisabled();
  expect(fetch).not.toHaveBeenCalled();
  await user.click(screen.getByRole('checkbox'));
  expect(fetch).not.toHaveBeenCalled();
  await user.click(button);
  expect(await screen.findByText(/This review covers 1 recorded finding/)).toBeVisible();
  expect(screen.getByRole('heading', { name: 'Gemini-assisted review' })).toBeVisible();
  expect(screen.queryByText('Built-in review guidance')).not.toBeInTheDocument();
  expect(mocks.plan.mock.calls[0]?.[0]).toEqual([{ ruleId: 'javascript/no-console', severity: 'LOW', count: 1 }]);
  expect(screen.getByText(/logger.info/)).toBeVisible();
  expect(screen.queryByText(/sensitive fixture/)).not.toBeInTheDocument();
  expect(fetch).toHaveBeenCalledTimes(1);
});
