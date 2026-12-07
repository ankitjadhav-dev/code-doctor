import { beforeEach, describe, expect, it, vi } from 'vitest';

const { tx, scopedInstallationClient, retrievePinnedJavaScriptSource, analyzeSourceBatch } = vi.hoisted(() => ({
  tx: {
    $queryRaw: vi.fn(), analysisRun: { count: vi.fn(), findFirst: vi.fn(), updateMany: vi.fn() },
    analysisEvent: { count: vi.fn(), create: vi.fn() },
    finding: { createMany: vi.fn() }, findingEvidence: { createMany: vi.fn() },
  },
  scopedInstallationClient: vi.fn(), retrievePinnedJavaScriptSource: vi.fn(), analyzeSourceBatch: vi.fn(),
}));
vi.mock('@code-doctor/database', () => ({ db: { $transaction: (callback: (arg: typeof tx) => unknown) => callback(tx) } }));
vi.mock('@/features/github/github-app.server', () => ({ scopedInstallationClient }));
vi.mock('./github-source.service', async (importOriginal) => ({
  ...await importOriginal<typeof import('./github-source.service')>(), retrievePinnedJavaScriptSource,
}));
vi.mock('./deterministic-analyzer', () => ({ analyzeSourceBatch }));

import { processQueuedAnalysis } from './analysis-processing.service';

const run = {
  id: 'run_1', status: 'QUEUED', organizationId: 'org_1', attempts: 0, leaseExpiresAt: null, failureCode: null, commitSha: 'a'.repeat(40),
  repository: { id: 'repo', organizationId: 'org_1', githubInstallationId: 'install', ownerLogin: 'acme', name: 'doctor', externalId: '42' },
  githubInstallation: { id: 'install', organizationId: 'org_1', installationId: 101n, suspendedAt: null },
};
const finding = { ruleId: 'javascript/no-debugger', title: 'Debugger statement', description: 'Remove it.', category: 'CODE_QUALITY', severity: 'MEDIUM', filePath: 'src/a.ts', line: 1, column: 1, excerpt: 'debugger;' };

describe('request-driven analysis attempts', () => {
  beforeEach(() => {
    vi.resetAllMocks();
    tx.analysisRun.findFirst.mockResolvedValue(run);
    tx.analysisRun.count.mockResolvedValue(0);
    tx.analysisEvent.count.mockResolvedValue(0);
    tx.analysisRun.updateMany.mockResolvedValue({ count: 1 });
    scopedInstallationClient.mockResolvedValue({});
    retrievePinnedJavaScriptSource.mockResolvedValue({ files: [{ path: 'src/a.ts', content: 'debugger;' }], skipped: 2 });
    analyzeSourceBatch.mockReturnValue({ findings: [finding], filesAnalyzed: 1, malformedFiles: 1, findingsTruncated: true, rulesEvaluated: 12 });
  });

  it('claims a single org-scoped attempt and submits only the persisted repo and SHA', async () => {
    expect(await processQueuedAnalysis('run_1', 'org_1')).toEqual({ id: 'run_1', status: 'COMPLETED' });
    expect(tx.analysisRun.findFirst).toHaveBeenCalledWith(expect.objectContaining({ where: { id: 'run_1', organizationId: 'org_1' } }));
    expect(tx.analysisRun.updateMany).toHaveBeenNthCalledWith(1, expect.objectContaining({
      where: { id: 'run_1', organizationId: 'org_1', status: 'QUEUED', attempts: 0 },
      data: expect.objectContaining({ status: 'RUNNING', attempts: 1, leaseExpiresAt: expect.any(Date) }),
    }));
    expect(scopedInstallationClient).toHaveBeenCalledWith(101n, '42', expect.any(AbortSignal));
    expect(retrievePinnedJavaScriptSource).toHaveBeenCalledWith(expect.objectContaining({ commitSha: run.commitSha, expectedRepositoryId: '42' }));
    expect(tx.analysisRun.updateMany).toHaveBeenLastCalledWith(expect.objectContaining({
      where: expect.objectContaining({ status: 'RUNNING', attempts: 1, githubInstallation: { id: 'install', organizationId: 'org_1', suspendedAt: null } }),
      data: expect.objectContaining({ status: 'COMPLETED', filesAnalyzed: 1, skippedFiles: 3, findingsTruncated: true, scoreVersion: 2, rulesEvaluated: 12 }),
    }));
    const findingId = tx.finding.createMany.mock.calls[0]![0].data[0].id;
    expect(findingId).toEqual(expect.any(String));
    expect(tx.findingEvidence.createMany).toHaveBeenCalledWith({ data: [{ findingId, filePath: 'src/a.ts', startLine: 1, endLine: 1, startColumn: 1, excerpt: 'debugger;' }] });
    expect(tx.analysisEvent.create).toHaveBeenLastCalledWith({ data: expect.objectContaining({ type: 'COMPLETED' }) });
  });

  it('returns not found without requesting GitHub for an inaccessible run', async () => {
    tx.analysisRun.findFirst.mockResolvedValue(null);
    await expect(processQueuedAnalysis('run_1', 'org_other')).rejects.toThrow('NOT_FOUND');
    expect(scopedInstallationClient).not.toHaveBeenCalled();
  });

  it.each([
    { githubInstallation: { ...run.githubInstallation, organizationId: 'other' } },
    { githubInstallation: { ...run.githubInstallation, suspendedAt: new Date() } },
    { repository: { ...run.repository, githubInstallationId: 'new_install' } },
    { commitSha: 'main' },
  ])('fails closed before network work if the binding or SHA was invalidated', async (override) => {
    tx.analysisRun.findFirst.mockResolvedValue({ ...run, ...override });
    expect((await processQueuedAnalysis('run_1', 'org_1')).status).toBe('FAILED');
    expect(scopedInstallationClient).not.toHaveBeenCalled();
  });

  it('cannot start when cancellation wins the QUEUED CAS', async () => {
    tx.analysisRun.updateMany.mockResolvedValueOnce({ count: 0 });
    await expect(processQueuedAnalysis('run_1', 'org_1')).rejects.toThrow('NOT_PROCESSABLE');
    expect(scopedInstallationClient).not.toHaveBeenCalled();
    expect(tx.analysisEvent.create).not.toHaveBeenCalled();
  });
  it.each([
    { status: 'RUNNING', attempts: 1, leaseExpiresAt: new Date('2099-01-01') },
    { status: 'FAILED', attempts: 2, failureCode: 'SOURCE_TIMEOUT' },
    { status: 'FAILED', attempts: 1, failureCode: 'REPOSITORY_NOT_AUTHORIZED' },
    { status: 'COMPLETED' }, { status: 'CANCELLED' },
  ])('rejects duplicate, terminal or ineligible retries %#', async (override) => {
    tx.analysisRun.findFirst.mockResolvedValue({ ...run, ...override });
    await expect(processQueuedAnalysis('run_1', 'org_1')).rejects.toThrow('NOT_PROCESSABLE');
    expect(tx.analysisRun.updateMany).not.toHaveBeenCalled();
  });
  it.each([
    { status: 'RUNNING', leaseExpiresAt: new Date(0) },
    { status: 'FAILED', failureCode: 'SOURCE_TIMEOUT' },
  ])('permits exactly one explicit retry for an expired lease or transient failure', async (override) => {
    tx.analysisRun.findFirst.mockResolvedValue({ ...run, ...override, attempts: 1 });
    expect((await processQueuedAnalysis('run_1', 'org_1')).status).toBe('COMPLETED');
    expect(tx.analysisRun.updateMany).toHaveBeenNthCalledWith(1, expect.objectContaining({ data: expect.objectContaining({ attempts: 2 }) }));
  });
  it('closes an abandoned final attempt without fetching again', async () => {
    tx.analysisRun.findFirst.mockResolvedValue({ ...run, status: 'RUNNING', attempts: 2, leaseExpiresAt: new Date(0) });
    expect((await processQueuedAnalysis('run_1', 'org_1')).status).toBe('FAILED');
    expect(tx.analysisRun.updateMany).toHaveBeenCalledWith(expect.objectContaining({ data: expect.objectContaining({ failureCode: 'ANALYSIS_INTERRUPTED' }) }));
    expect(scopedInstallationClient).not.toHaveBeenCalled();
  });
  it('a superseded request can neither complete nor fail a newer attempt', async () => {
    tx.analysisRun.updateMany.mockResolvedValueOnce({ count: 1 }).mockResolvedValue({ count: 0 });
    await expect(processQueuedAnalysis('run_1', 'org_1')).rejects.toThrow('NOT_PROCESSABLE');
    expect(tx.analysisRun.updateMany).toHaveBeenLastCalledWith(expect.objectContaining({ where: { id: 'run_1', organizationId: 'org_1', status: 'RUNNING', attempts: 1 } }));
    expect(tx.finding.createMany).not.toHaveBeenCalled();
    expect(tx.analysisEvent.create).toHaveBeenCalledTimes(1);
  });
  it('rejects starts when the workspace concurrency or rolling attempt budget is exceeded', async () => {
    tx.analysisRun.count.mockResolvedValueOnce(1);
    await expect(processQueuedAnalysis('run_1', 'org_1')).rejects.toThrow('BUSY');
    tx.analysisEvent.count.mockResolvedValue(6);
    await expect(processQueuedAnalysis('run_1', 'org_1')).rejects.toThrow('RATE_LIMITED');
    expect(scopedInstallationClient).not.toHaveBeenCalled();
  });
  it('records a safe failure when result persistence throws', async () => {
    tx.findingEvidence.createMany.mockRejectedValue(new Error('confidential diagnostic'));
    expect(await processQueuedAnalysis('run_1', 'org_1')).toEqual({ id: 'run_1', status: 'FAILED' });
    expect(tx.analysisEvent.create).toHaveBeenLastCalledWith({ data: expect.objectContaining({ type: 'FAILED', message: expect.not.stringContaining('confidential') }) });
  });
  it.each([[404, 'REPOSITORY_NOT_AUTHORIZED'], [429, 'SOURCE_RATE_LIMITED'], [503, 'SOURCE_UNAVAILABLE']])(
    'maps GitHub token failure %s without saving upstream diagnostics', async (status, failureCode) => {
      scopedInstallationClient.mockRejectedValue({ status, message: 'confidential diagnostic' });
      expect((await processQueuedAnalysis('run_1', 'org_1')).status).toBe('FAILED');
      expect(tx.analysisRun.updateMany).toHaveBeenLastCalledWith(expect.objectContaining({ data: expect.objectContaining({ failureCode }) }));
      expect(retrievePinnedJavaScriptSource).not.toHaveBeenCalled();
    },
  );
  it('publishes no scoreable result when nothing parses', async () => {
    analyzeSourceBatch.mockReturnValue({ findings: [], filesAnalyzed: 0, malformedFiles: 1, findingsTruncated: false });
    expect((await processQueuedAnalysis('run_1', 'org_1')).status).toBe('FAILED');
    expect(tx.finding.createMany).not.toHaveBeenCalled();
  });
});
