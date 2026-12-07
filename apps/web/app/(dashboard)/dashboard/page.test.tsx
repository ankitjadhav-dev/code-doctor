import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import DashboardPage from './page';

const { workspaceOverview, listAnalysisRunsForOrganization } = vi.hoisted(() => ({ workspaceOverview: vi.fn(), listAnalysisRunsForOrganization: vi.fn() }));
vi.mock('@/server/authorization', () => ({ requireWorkspace: async () => ({ organization: { id: 'current-org', name: 'Dev workspace' } }) }));
vi.mock('@/features/analyses/analysis-run-query.service', () => ({ HISTORY_PAGE_SIZE: 20, workspaceOverview, listAnalysisRunsForOrganization }));
afterEach(cleanup);

describe('workspace dashboard', () => {
  it('shows onboarding, not a fabricated score or a trend, when the workspace has no runs', async () => {
    workspaceOverview.mockResolvedValue({ total: 0, completed: 0, failed: 0, installations: 0, repositories: 0, latest: null, comparison: null });
    listAnalysisRunsForOrganization.mockResolvedValue([]);
    render(await DashboardPage({ searchParams: Promise.resolve({}) }));
    expect(screen.getByRole('heading', { name: 'Start your first review' })).toBeVisible();
    expect(screen.getByText(/No measured score yet/)).toBeVisible();
    expect(screen.getByRole('link', { name: 'Connect GitHub' })).toHaveAttribute('href', '/analyses/new');
  });
  it('links to persisted analyses and to the earlier comparable report used for a measured delta', async () => {
    workspaceOverview.mockResolvedValue({ total: 2, completed: 2, failed: 0, installations: 1, repositories: 1,
      latest: { id: 'run-2', name: 'acme/api', branch: 'main', commit: 'b'.repeat(40), score: 97, scoreVersion: 2, severityDistribution: { CRITICAL: 0, HIGH: 1, MEDIUM: 1, LOW: 0, INFO: 0 } }, comparison: { id: 'run-1', delta: 3 } });
    listAnalysisRunsForOrganization.mockResolvedValue([{ id: 'run-2', status: 'COMPLETED', repository: { fullName: 'acme/api' }, _count: { findings: 2 }, branch: 'main', commitSha: 'b'.repeat(40), createdAt: new Date('2025-04-02') }]);
    render(await DashboardPage({ searchParams: Promise.resolve({ page: '2' }) }));
    expect(listAnalysisRunsForOrganization).toHaveBeenCalledWith('current-org', 2);
    expect(screen.getByRole('link', { name: /3 points vs/ })).toHaveAttribute('href', '/analyses/run-1');
    expect(screen.getByRole('list', { name: 'Latest report severity distribution' })).toHaveTextContent('HIGH1');
    expect(screen.getByText(/scoring v2/)).toBeVisible();
    expect(screen.getByRole('link', { name: /acme\/api.*2 findings/i })).toHaveAttribute('href', '/analyses/run-2');
    expect(screen.getByRole('link', { name: /Newer/ })).toHaveAttribute('href', '/dashboard?page=1');
  });
});
