import { beforeEach, describe, expect, it, vi } from 'vitest';

const updateMany = vi.fn(); const eventCreate = vi.fn(); const findFirst = vi.fn(); const repositoryFindFirst = vi.fn(); const installationFindFirst = vi.fn(); const analysisCreate = vi.fn(); const installationClient = vi.fn();
const transaction = vi.fn(async (callback: (tx: unknown) => unknown) => callback({ analysisRun: { updateMany, findFirst }, analysisEvent: { create: eventCreate } }));
vi.mock('@code-doctor/database', () => ({ db: { $transaction: transaction, repository: { findFirst: repositoryFindFirst }, gitHubInstallation: { findFirst: installationFindFirst }, analysisRun: { create: analysisCreate } } }));
vi.mock('@/features/github/github-app.server', () => ({ scopedInstallationClient: installationClient }));

describe('cancelQueuedAnalysis', () => {
  beforeEach(() => { vi.clearAllMocks(); findFirst.mockResolvedValue({ id: 'run_1', status: 'CANCELLED' }); });

  it('cancels an organization-scoped queued run and appends one event', async () => {
    updateMany.mockResolvedValue({ count: 1 });
    const { cancelQueuedAnalysis } = await import('./analysis-run.service');
    await cancelQueuedAnalysis('run_1', 'org_1');
    expect(updateMany).toHaveBeenCalledWith(expect.objectContaining({ where: { id: 'run_1', organizationId: 'org_1', status: 'QUEUED' }, data: expect.objectContaining({ status: 'CANCELLED' }) }));
    expect(eventCreate).toHaveBeenCalledTimes(1);
    expect(eventCreate).toHaveBeenCalledWith({ data: expect.objectContaining({ analysisRunId: 'run_1', type: 'CANCELLED' }) });
  });

  it.each(['foreign organization', 'already cancelled', 'non-queued status'])('rejects %s when no queued row transitions', async () => {
    updateMany.mockResolvedValue({ count: 0 });
    const { cancelQueuedAnalysis } = await import('./analysis-run.service');
    await expect(cancelQueuedAnalysis('run_1', 'org_1')).rejects.toThrow('ANALYSIS_NOT_CANCELLABLE');
    expect(eventCreate).not.toHaveBeenCalled();
  });
});

describe('createQueuedAnalysis', () => {
  beforeEach(() => { vi.clearAllMocks(); });

  it('uses the GitHub-resolved branch SHA rather than any client-supplied value', async () => {
    repositoryFindFirst.mockResolvedValue({ id: 'repository_1', externalId: '42', ownerLogin: 'acme', name: 'doctor' });
    installationFindFirst.mockResolvedValue({ id: 'installation_1', installationId: 101 });
    const get = vi.fn().mockResolvedValue({ data: { id: 42, archived: false, disabled: false } });
    const getBranch = vi.fn().mockResolvedValue({ data: { name: 'main', commit: { sha: 'a'.repeat(40) } } });
    installationClient.mockResolvedValue({ rest: { repos: { get, getBranch } } });
    analysisCreate.mockResolvedValue({ id: 'run_1', status: 'QUEUED', branch: 'main', commitSha: 'a'.repeat(40) });
    const { createQueuedAnalysis } = await import('./analysis-run.service');
    const request = { organizationId: 'org_1', userId: 'user_1', installationId: 'installation_1', repositoryId: 'repository_1', branch: 'main', commitSha: 'b'.repeat(40) };
    const run = await createQueuedAnalysis(request);
    expect(installationClient).toHaveBeenCalledWith(101, '42');
    expect(getBranch).toHaveBeenCalledWith({ owner: 'acme', repo: 'doctor', branch: 'main' });
    expect(analysisCreate).toHaveBeenCalledWith(expect.objectContaining({ data: expect.objectContaining({ branch: 'main', commitSha: 'a'.repeat(40) }) }));
    expect(analysisCreate).not.toHaveBeenCalledWith(expect.objectContaining({ data: expect.objectContaining({ commitSha: 'b'.repeat(40) }) }));
    expect(run.commitSha).toBe('a'.repeat(40));
  });

  it('cannot bypass organization-scoped repository authorization', async () => {
    repositoryFindFirst.mockResolvedValue(null);
    installationFindFirst.mockResolvedValue({ id: 'installation_1', installationId: 101 });
    const { createQueuedAnalysis } = await import('./analysis-run.service');
    await expect(createQueuedAnalysis({ organizationId: 'org_2', userId: 'user_1', installationId: 'installation_1', repositoryId: 'repository_1', branch: 'main' })).rejects.toThrow('REPOSITORY_NOT_AUTHORIZED');
    expect(installationClient).not.toHaveBeenCalled();
  });
});
