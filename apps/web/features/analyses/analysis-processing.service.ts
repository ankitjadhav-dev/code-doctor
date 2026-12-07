import { randomUUID } from 'node:crypto';
import { db, type Prisma } from '@code-doctor/database';
import { scopedInstallationClient } from '@/features/github/github-app.server';
import { analyzeSourceBatch } from './deterministic-analyzer';
import { CURRENT_SCORE_VERSION } from './analysis-health';
import { retrievePinnedJavaScriptSource, SourceRetrievalError } from './github-source.service';
import { ATTEMPT_LEASE_MS, MAX_ATTEMPTS, processAction } from './analysis-process-policy';

const WORK_BUDGET_MS = 30_000; // Leave time for database writes before the 60s host limit.
const MAX_STARTS_PER_WINDOW = 6;
const START_WINDOW_MS = 10 * 60_000;

export class ProcessingError extends Error {
  constructor(readonly code: 'NOT_FOUND' | 'NOT_PROCESSABLE' | 'BUSY' | 'RATE_LIMITED') {
    super(code);
  }
}

function tokenFailure(error: unknown): SourceRetrievalError {
  const info = error && typeof error === 'object' ? error as { status?: number; name?: string; message?: string } : {};
  const code = info.status === 429 || (info.status === 403 && /rate limit/i.test(info.message ?? '')) ? 'SOURCE_RATE_LIMITED'
    : info.name === 'TimeoutError' || info.name === 'AbortError' ? 'SOURCE_TIMEOUT'
    : info.status && [401, 403, 404, 422].includes(info.status) ? 'REPOSITORY_NOT_AUTHORIZED' : 'SOURCE_UNAVAILABLE';
  return new SourceRetrievalError(code, 'GitHub could not authorize this repository request.');
}

const failureMessages = {
  ANALYSIS_CONFIGURATION_INVALID: 'The pinned repository or installation is unavailable. Reconnect and create a new analysis.',
  REPOSITORY_NOT_AUTHORIZED: 'GitHub access to the selected repository could not be verified.',
  SOURCE_EMPTY: 'No supported, parseable JavaScript or TypeScript files were available within scan limits.',
  SOURCE_TREE_TRUNCATED: 'The repository tree exceeds the supported scan limit.',
  SOURCE_RATE_LIMITED: 'GitHub temporarily rate-limited the scan. Retry later.',
  SOURCE_TIMEOUT: 'GitHub source retrieval exceeded its time budget.',
  SOURCE_UNAVAILABLE: 'GitHub could not return the pinned source.',
  ANALYSIS_TIMEOUT: 'Analysis exceeded its time budget.',
  ANALYSIS_INTERRUPTED: 'The last attempt expired before it saved a result.',
  ANALYSIS_FAILED: 'The scan could not save a report. No partial findings were published.',
} satisfies Record<string, string>;

async function finishFailed(tx: Prisma.TransactionClient, id: string, organizationId: string, attempts: number, code: string) {
  const message = Object.hasOwn(failureMessages, code) ? failureMessages[code as keyof typeof failureMessages] : failureMessages.ANALYSIS_FAILED;
  const changed = await tx.analysisRun.updateMany({
    where: { id, organizationId, status: 'RUNNING', attempts },
    data: { status: 'FAILED', statusDetail: message, failureCode: code, failedAt: new Date(), leaseExpiresAt: null },
  });
  if (changed.count !== 1) throw new ProcessingError('NOT_PROCESSABLE');
  await tx.analysisEvent.create({ data: { analysisRunId: id, type: 'FAILED', message } });
  return { id, status: 'FAILED' as const };
}

async function claim(id: string, organizationId: string) {
  return db.$transaction(async (tx) => {
    // Serialize *admissions* for one workspace, not network or parser work. This makes
    // the concurrency cap and rolling attempt budget apply across server instances.
    await tx.$queryRaw`SELECT id FROM "Organization" WHERE id = ${organizationId} FOR UPDATE`;
    const run = await tx.analysisRun.findFirst({
      where: { id, organizationId },
      include: { repository: true, githubInstallation: true },
    });
    if (!run) throw new ProcessingError('NOT_FOUND');
    const now = new Date();
    if (!processAction(run, now)) throw new ProcessingError('NOT_PROCESSABLE');
    if (run.status === 'RUNNING' && run.attempts >= MAX_ATTEMPTS) {
      return { terminal: await finishFailed(tx, id, organizationId, run.attempts, 'ANALYSIS_INTERRUPTED') } as const;
    }

    const active = await tx.analysisRun.count({
      where: { organizationId, status: 'RUNNING', leaseExpiresAt: { gt: now } },
    });
    if (active) throw new ProcessingError('BUSY');
    const recent = await tx.analysisEvent.count({
      where: { analysisRun: { organizationId }, type: 'STARTED', createdAt: { gt: new Date(+now - START_WINDOW_MS) } },
    });
    if (recent >= MAX_STARTS_PER_WINDOW) throw new ProcessingError('RATE_LIMITED');

    const attempts = run.attempts + 1;
    const changed = await tx.analysisRun.updateMany({
      where: { id, organizationId, status: run.status, attempts: run.attempts },
      data: {
        status: 'RUNNING', startedAt: now, leaseExpiresAt: new Date(+now + ATTEMPT_LEASE_MS),
        statusDetail: 'Reading bounded source from the pinned commit.', attempts,
        failedAt: null, failureCode: null,
      },
    });
    if (changed.count !== 1) throw new ProcessingError('NOT_PROCESSABLE');
    await tx.analysisEvent.create({
      data: { analysisRunId: id, type: 'STARTED', message: `Analysis attempt ${attempts} started${run.status === 'RUNNING' ? ' after an interrupted request' : ''}.` },
    });
    return { run, attempts } as const;
  });
}

export async function processQueuedAnalysis(id: string, organizationId: string) {
  const claimed = await claim(id, organizationId);
  if (claimed.terminal) return claimed.terminal;
  const { run, attempts } = claimed;
  const install = run.githubInstallation;
  const repo = run.repository;
  const fail = (code: string) => db.$transaction((tx) => finishFailed(tx, id, organizationId, attempts, code));
  if (!install || install.organizationId !== organizationId || install.suspendedAt ||
    repo.organizationId !== organizationId || repo.githubInstallationId !== install.id || repo.isArchived ||
    !repo.ownerLogin || !run.commitSha || !/^[a-f\d]{40}$/i.test(run.commitSha)) {
    return fail('ANALYSIS_CONFIGURATION_INVALID');
  }

  const deadline = Date.now() + WORK_BUDGET_MS;
  const signal = AbortSignal.timeout(WORK_BUDGET_MS);
  try {
    const client = await scopedInstallationClient(install.installationId, repo.externalId, signal)
      .catch((error: unknown) => { throw tokenFailure(error); });
    const source = await retrievePinnedJavaScriptSource({
      client, owner: repo.ownerLogin, repository: repo.name, expectedRepositoryId: repo.externalId,
      commitSha: run.commitSha, timeoutMs: Math.max(1, Math.min(20_000, deadline - Date.now())),
    });
    const report = analyzeSourceBatch(source.files, { deadline });
    if (Date.now() >= deadline) return await fail('ANALYSIS_TIMEOUT');
    if (!report.filesAnalyzed) return await fail('SOURCE_EMPTY');
    const skippedFiles = source.skipped + report.malformedFiles;
    const findings = report.findings.map((item) => ({ item, findingId: randomUUID() }));
    const message = `Analyzed ${report.filesAnalyzed} files; ${skippedFiles} skipped. Saved ${findings.length} findings${report.findingsTruncated ? ' (finding limit reached)' : ''}.`;

    return await db.$transaction(async (tx) => {
      // Fencing on attempts means an expired/recovered request can never publish over its successor.
      const changed = await tx.analysisRun.updateMany({
        where: { id, organizationId, status: 'RUNNING', attempts, leaseExpiresAt: { gt: new Date() },
          githubInstallation: { id: install.id, organizationId, suspendedAt: null },
          repository: { id: repo.id, organizationId, githubInstallationId: install.id, isArchived: false } },
        data: { status: 'COMPLETED', completedAt: new Date(), leaseExpiresAt: null, statusDetail: message,
          filesAnalyzed: report.filesAnalyzed, skippedFiles, findingsTruncated: report.findingsTruncated,
          scoreVersion: CURRENT_SCORE_VERSION, rulesEvaluated: report.rulesEvaluated },
      });
      if (!changed.count) throw new ProcessingError('NOT_PROCESSABLE');
      // Findings are only published with the terminal transition. No result deletion or per-row roundtrips.
      if (findings.length) {
        await tx.finding.createMany({ data: findings.map(({ item, findingId }) => ({
          id: findingId, analysisRunId: id, ruleId: item.ruleId, title: item.title,
          description: item.description, category: item.category, severity: item.severity,
        })) });
        await tx.findingEvidence.createMany({ data: findings.map(({ item, findingId }) => ({
          findingId, filePath: item.filePath, startLine: item.line, endLine: item.line, startColumn: item.column,
          excerpt: item.excerpt,
        })) });
      }
      await tx.analysisEvent.create({ data: { analysisRunId: id, type: 'COMPLETED', message } });
      return { id, status: 'COMPLETED' as const };
    });
  } catch (error) {
    // Even on failed authorization/persistence, only this attempt may write a failure event.
    const code = signal.aborted || Date.now() >= deadline ? 'ANALYSIS_TIMEOUT'
      : error instanceof SourceRetrievalError ? error.code
      : error instanceof ProcessingError ? 'REPOSITORY_NOT_AUTHORIZED' : 'ANALYSIS_FAILED';
    return fail(code);
  }
}
