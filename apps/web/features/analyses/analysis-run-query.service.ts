import { db } from '@code-doctor/database';
import { deriveHealthScores } from './analysis-health';

/** Reads a run through the organization boundary; route parameters are never authority. */
export function findAnalysisRunForOrganization(analysisId: string, organizationId: string) {
  return db.analysisRun.findFirst({
    where: { id: analysisId, organizationId },
    include: {
      repository: { select: { fullName: true } },
      events: { orderBy: { createdAt: 'asc' } },
      findings: { include: { evidence: true }, orderBy: { createdAt: 'asc' } },
    },
  });
}

export const HISTORY_PAGE_SIZE = 20;
export function listAnalysisRunsForOrganization(organizationId: string, page = 1) {
  return db.analysisRun.findMany({
    where: { organizationId },
    select: { id: true, status: true, branch: true, commitSha: true, createdAt: true, repository: { select: { fullName: true } }, _count: { select: { findings: true } } },
    orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
    skip: (page - 1) * HISTORY_PAGE_SIZE,
    take: HISTORY_PAGE_SIZE + 1,
  });
}

// At most two scored runs, 500 (the engine's retention cap) + one sentinel each.
// No source, evidence, descriptions, credentials or full repository records.
const scoreFields = {
  id: true, repositoryId: true, branch: true, commitSha: true, completedAt: true,
  filesAnalyzed: true, skippedFiles: true, findingsTruncated: true, scoreVersion: true, rulesEvaluated: true,
  repository: { select: { fullName: true } }, findings: { take: 501, select: { category: true, severity: true, ruleId: true } },
} as const;

export async function workspaceOverview(organizationId: string) {
  const scope = { organizationId };
  const [statuses, repositories, installations, latest] = await Promise.all([
    db.analysisRun.groupBy({ by: ['status'], where: scope, _count: { _all: true } }),
    db.repository.count({ where: { ...scope, isArchived: false, githubInstallation: { organizationId, suspendedAt: null } } }),
    db.gitHubInstallation.count({ where: { ...scope, suspendedAt: null } }),
    db.analysisRun.findFirst({
      where: { ...scope, status: 'COMPLETED', completedAt: { not: null }, filesAnalyzed: { gt: 0 }, skippedFiles: { not: null }, findingsTruncated: { not: null } },
      orderBy: [{ completedAt: 'desc' }, { id: 'desc' }], select: scoreFields,
    }),
  ]);
  const stats = Object.fromEntries(statuses.map((row) => [row.status, row._count._all]));
  const scoreOf = (run: typeof latest) => run && run.filesAnalyzed && run.skippedFiles !== null && run.findingsTruncated !== null && run.findings.length <= 500
    ? deriveHealthScores(run.findings, { filesAnalyzed: run.filesAnalyzed, skippedFiles: run.skippedFiles, findingsTruncated: run.findingsTruncated, scoreVersion: run.scoreVersion, rulesEvaluated: run.rulesEvaluated }) : null;
  const health = scoreOf(latest);
  // Never compare different repos/branches, repeated scans of the same commit, or
  // partial samples. Equal file counts don't imply identical contents.
  const prior = latest?.branch && latest.commitSha && latest.completedAt && latest.rulesEvaluated != null && health && !health.limited
    ? await db.analysisRun.findFirst({
      where: { ...scope, status: 'COMPLETED', repositoryId: latest.repositoryId, branch: latest.branch,
        commitSha: { not: latest.commitSha }, completedAt: { lt: latest.completedAt },
        filesAnalyzed: latest.filesAnalyzed, skippedFiles: 0, findingsTruncated: false,
        scoreVersion: latest.scoreVersion, rulesEvaluated: latest.rulesEvaluated },
      orderBy: [{ completedAt: 'desc' }, { id: 'desc' }], select: scoreFields,
    }) : null;
  const priorScore = prior && latest && prior.scoreVersion === latest.scoreVersion && prior.rulesEvaluated === latest.rulesEvaluated ? scoreOf(prior) : null;
  const severityDistribution: Record<string, number> = {
    CRITICAL: 0, HIGH: 0, MEDIUM: 0, LOW: 0, INFO: 0,
  };
  for (const finding of latest?.findings ?? []) {
    severityDistribution[finding.severity] = (severityDistribution[finding.severity] ?? 0) + 1;
  }
  return {
    total: statuses.reduce((total, row) => total + row._count._all, 0),
    completed: stats.COMPLETED ?? 0, failed: stats.FAILED ?? 0, repositories, installations,
    latest: latest && health ? {
      id: latest.id, name: latest.repository.fullName, branch: latest.branch, commit: latest.commitSha,
      score: health.overall, scoreVersion: latest.scoreVersion, rulesEvaluated: latest.rulesEvaluated,
      limited: health.limited, severityDistribution,
    } : null,
    comparison: health && prior && priorScore ? { delta: health.overall - priorScore.overall, id: prior.id, commit: prior.commitSha } : null,
  };
}

export function workspaceConnections(organizationId: string) {
  return db.gitHubInstallation.findMany({
    where: { organizationId }, take: 21, orderBy: [{ accountLogin: 'asc' }, { id: 'asc' }],
    select: { id: true, installationId: true, accountLogin: true, accountType: true, suspendedAt: true, repositorySelection: true },
  });
}
