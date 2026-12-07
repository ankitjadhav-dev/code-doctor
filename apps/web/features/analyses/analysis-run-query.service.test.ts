import { beforeEach, describe, expect, it, vi } from 'vitest';

const findFirst = vi.fn();
const findMany = vi.fn();
const groupBy = vi.fn(), countRepos = vi.fn(), countInstallations = vi.fn(), findConnections = vi.fn();
vi.mock('@code-doctor/database', () => ({ db: { analysisRun: { findFirst, findMany, groupBy }, repository: { count: countRepos }, gitHubInstallation: { count: countInstallations, findMany: findConnections } } }));

describe('findAnalysisRunForOrganization', () => {
  it('queries the run through the current organization boundary', async () => {
    findFirst.mockResolvedValue(null);
    const { findAnalysisRunForOrganization } = await import('./analysis-run-query.service');

    await findAnalysisRunForOrganization('run_123', 'org_456');

    expect(findFirst).toHaveBeenCalledWith(expect.objectContaining({
      where: { id: 'run_123', organizationId: 'org_456' },
      include: expect.objectContaining({ findings: expect.objectContaining({ include: { evidence: true } }) }),
    }));
  });

  it('lists history only through the current organization boundary', async () => {
    findMany.mockResolvedValue([]);
    const { listAnalysisRunsForOrganization } = await import('./analysis-run-query.service');
    await listAnalysisRunsForOrganization('org_456');
    expect(findMany).toHaveBeenCalledWith(expect.objectContaining({ where: { organizationId: 'org_456' } }));
  });
});

describe('workspace overview', () => {
  const recent = { id: 'new', repositoryId: 'repo', repository: { fullName: 'example/tools' }, branch: 'main', commitSha: 'a'.repeat(40), completedAt: new Date(), filesAnalyzed: 1, skippedFiles: 0, findingsTruncated: false, scoreVersion: 2, rulesEvaluated: 12, findings: [] };
  beforeEach(() => {
    vi.resetAllMocks();
    groupBy.mockResolvedValue([{ status: 'QUEUED', _count: { _all: 2 } }, { status: 'COMPLETED', _count: { _all: 3 } }, { status: 'FAILED', _count: { _all: 1 } }]);
    countRepos.mockResolvedValue(4); countInstallations.mockResolvedValue(2);
  });
  it('counts real org rows and compares only earlier, measured samples on a distinct commit of the same repo and branch', async () => {
    findFirst.mockResolvedValueOnce(recent).mockResolvedValueOnce({ ...recent, id: 'previous', commitSha: 'b'.repeat(40), findings: [{ severity: 'MEDIUM', category: 'CODE_QUALITY', ruleId: 'javascript/no-debugger' }] });
    const { workspaceOverview } = await import('./analysis-run-query.service');
    const result = await workspaceOverview('mine');
    expect(result).toMatchObject({ total: 6, completed: 3, failed: 1, repositories: 4, installations: 2, latest: { score: 100, scoreVersion: 2, rulesEvaluated: 12 }, comparison: { id: 'previous', delta: 3 } });
    expect(groupBy).toHaveBeenCalledWith(expect.objectContaining({ where: { organizationId: 'mine' } }));
    expect(countRepos).toHaveBeenCalledWith({ where: { organizationId: 'mine', isArchived: false, githubInstallation: { organizationId: 'mine', suspendedAt: null } } });
    expect(findFirst).toHaveBeenLastCalledWith(expect.objectContaining({ where: expect.objectContaining({ organizationId: 'mine', repositoryId: 'repo', branch: 'main', commitSha: { not: recent.commitSha }, completedAt: { lt: recent.completedAt }, filesAnalyzed: 1, skippedFiles: 0, findingsTruncated: false, scoreVersion: 2, rulesEvaluated: 12 }) }));
  });
  it('shows a historical 99 using its original method and does not compare unrecorded rule coverage', async () => {
    findFirst.mockResolvedValue({ ...recent, scoreVersion: 1, rulesEvaluated: null, findings: [{ category: 'CODE_QUALITY', severity: 'LOW', ruleId: 'javascript/no-console' }] });
    const { workspaceOverview } = await import('./analysis-run-query.service');
    const summary = await workspaceOverview('mine');
    expect(summary.latest).toMatchObject({ score: 99, scoreVersion: 1, severityDistribution: { LOW: 1, HIGH: 0 } });
    expect(summary.comparison).toBeNull();
    expect(findFirst).toHaveBeenCalledTimes(1);
  });
  it.each([{ scoreVersion: 1, rulesEvaluated: null }, { scoreVersion: 2, rulesEvaluated: 11 }])('never surfaces an incompatible baseline', async method => {
    findFirst.mockResolvedValueOnce(recent).mockResolvedValueOnce({ ...recent, ...method });
    const { workspaceOverview } = await import('./analysis-run-query.service');
    expect((await workspaceOverview('mine')).comparison).toBeNull();
  });
  it.each([null, { ...recent, skippedFiles: 1 }, { ...recent, findingsTruncated: true }])('does not invent trends for unmeasured or partial scans', async (latest) => {
    findFirst.mockResolvedValue(latest);
    const { workspaceOverview } = await import('./analysis-run-query.service');
    const result = await workspaceOverview('mine');
    expect(result.comparison).toBeNull();
    expect(findFirst).toHaveBeenCalledTimes(1);
    if (!latest) expect(result.latest).toBeNull();
  });
  it('bounds settings to the current organization and selects no installation secrets', async () => {
    findConnections.mockResolvedValue([]);
    const { workspaceConnections } = await import('./analysis-run-query.service');
    await workspaceConnections('mine');
    expect(findConnections).toHaveBeenCalledWith({ where: { organizationId: 'mine' }, take: 21, orderBy: expect.any(Array), select: { id: true, installationId: true, accountLogin: true, accountType: true, suspendedAt: true, repositorySelection: true } });
  });
});
