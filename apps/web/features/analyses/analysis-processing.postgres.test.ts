// @vitest-environment node
import { randomInt, randomUUID } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { db } from '@code-doctor/database';
import { requireIsolatedPostgres } from '@/test/isolated-postgres';
import { deriveHealthScores } from './analysis-health';
import { findAnalysisRunForOrganization } from './analysis-run-query.service';
import { processQueuedAnalysis } from './analysis-processing.service';

const { scopedInstallationClient } = vi.hoisted(() => ({ scopedInstallationClient: vi.fn() }));
vi.mock('@/features/github/github-app.server', () => ({ scopedInstallationClient }));

// Explicit opt-in ONLY; normal unit tests never write to a database. The only
// deleted records are the fresh UUID-tagged fixture workspace and its owner.
describe.skipIf(process.env.CODE_DOCTOR_POSTGRES_TEST !== '1')('real PostgreSQL report transaction', () => {
  const tag = 'test-' + randomUUID();
  const ownerId = tag + '-user', orgId = tag + '-org', installId = tag + '-install', repoId = tag + '-repo', runId = tag + '-run';
  const sha = 'a'.repeat(40), tree = 'b'.repeat(40), blob = 'c'.repeat(40);
  const bytes = Buffer.from('debugger;\nconsole.log("fixture argument must not be saved");');
  const client = { rest: {
    repos: { get: async () => ({ data: { id: 42 } }) },
    git: {
      getCommit: vi.fn(async () => ({ data: { sha, tree: { sha: tree } } })),
      getTree: async () => ({ data: { sha: tree, tree: [{ path: 'src/test.ts', type: 'blob', mode: '100644', sha: blob, size: bytes.length }] } }),
      getBlob: async () => ({ data: { sha: blob, encoding: 'base64', content: bytes.toString('base64') } }),
    },
  } };
  let created = false;
  beforeAll(async () => {
    requireIsolatedPostgres();
    await db.$transaction(async (tx) => {
      await tx.user.create({ data: { id: ownerId } });
      await tx.organization.create({ data: { id: orgId, ownerId, name: 'Ephemeral test fixture', slug: tag } });
      await tx.gitHubInstallation.create({ data: { id: installId, organizationId: orgId, installationId: BigInt(randomInt(1_000_000_000, 999_999_999_999)), accountLogin: 'fixture', accountType: 'USER', repositorySelection: 'SELECTED' } });
      await tx.repository.create({ data: { id: repoId, organizationId: orgId, githubInstallationId: installId, provider: 'GITHUB', ownerLogin: 'fixture', externalId: '42', name: 'repo', fullName: 'fixture/repo' } });
      await tx.analysisRun.create({ data: { id: runId, repositoryId: repoId, organizationId: orgId, githubInstallationId: installId, status: 'QUEUED', branch: 'main', commitSha: sha } });
    });
    created = true;
  });
  afterAll(async () => {
    try {
      if (created) await db.$transaction([
        db.organization.delete({ where: { id: orgId, slug: tag, ownerId } }),
        db.user.delete({ where: { id: ownerId } }),
      ]);
    } finally { await db.$disconnect(); }
  });

  it('fences a late processor after crash recovery and publishes exactly one complete, scoreable report', async () => {
    let started!: () => void, resume!: () => void;
    const inFlight = new Promise<void>((done) => { started = done; });
    const resumeOriginal = new Promise<void>((done) => { resume = done; });
    scopedInstallationClient.mockImplementationOnce(async () => { started(); await resumeOriginal; return client; }).mockResolvedValue(client);
    const first = processQueuedAnalysis(runId, orgId);
    try {
      await Promise.race([inFlight, first.then(() => { throw new Error('Expected an active first attempt'); })]);
      await expect(processQueuedAnalysis(runId, orgId)).rejects.toThrow('NOT_PROCESSABLE');
      expect(await findAnalysisRunForOrganization(runId, tag + '-other')).toBeNull();
      // Simulate the host dying. Only this fixture's in-flight lease is expired.
      await db.analysisRun.update({ where: { id: runId, organizationId: orgId, status: 'RUNNING', attempts: 1 }, data: { leaseExpiresAt: new Date(0) } });
      expect(await processQueuedAnalysis(runId, orgId)).toEqual({ id: runId, status: 'COMPLETED' });
    } finally {
      resume();
      await expect(first).rejects.toThrow('NOT_PROCESSABLE');
    }
    const report = await findAnalysisRunForOrganization(runId, orgId);
    expect(report).toMatchObject({ status: 'COMPLETED', attempts: 2, commitSha: sha, filesAnalyzed: 1, skippedFiles: 0, findingsTruncated: false, leaseExpiresAt: null, scoreVersion: 2, rulesEvaluated: 12 });
    expect(report!.events.map(({ type }) => type)).toEqual(['STARTED', 'STARTED', 'COMPLETED']);
    expect(report!.findings.map(({ ruleId }) => ruleId).sort()).toEqual(['javascript/no-console', 'javascript/no-debugger']);
    expect(report!.findings.flatMap(({ evidence }) => evidence.map(({ filePath, excerpt }) => [filePath, excerpt])).sort()).toEqual([['src/test.ts', 'console'], ['src/test.ts', 'debugger']]);
    expect(deriveHealthScores(report!.findings, { filesAnalyzed: report!.filesAnalyzed!, skippedFiles: report!.skippedFiles!, findingsTruncated: report!.findingsTruncated!, scoreVersion: report!.scoreVersion, rulesEvaluated: report!.rulesEvaluated })).toMatchObject({ overall: 95, codeQuality: 81 });
    expect(client.rest.git.getCommit).toHaveBeenCalledWith(expect.objectContaining({ commit_sha: sha }));
  }, 20_000);
});
