// Retry/recovery is explicit and request-driven. No worker is running between requests.
export const MAX_ATTEMPTS = 2;
export const ATTEMPT_LEASE_MS = 60_000;

type AttemptState = {
  status: string;
  attempts: number;
  leaseExpiresAt: Date | null;
  failureCode: string | null;
};

const retryable = new Set(['SOURCE_RATE_LIMITED', 'SOURCE_TIMEOUT', 'SOURCE_UNAVAILABLE', 'ANALYSIS_TIMEOUT', 'ANALYSIS_INTERRUPTED', 'ANALYSIS_FAILED']);

export function processAction(run: AttemptState, now = new Date()): string | null {
  if (run.status === 'RUNNING' && (!run.leaseExpiresAt || run.leaseExpiresAt <= now)) {
    return run.attempts >= MAX_ATTEMPTS ? 'Close interrupted run' : 'Recover interrupted run';
  }
  if (run.attempts >= MAX_ATTEMPTS) return null;
  if (run.status === 'QUEUED') return 'Run deterministic analysis';
  if (run.status === 'FAILED' && run.failureCode && retryable.has(run.failureCode)) return 'Retry analysis';
  return null;
}
