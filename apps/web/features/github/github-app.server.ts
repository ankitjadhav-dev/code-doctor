import { App, Octokit } from 'octokit';
import { env } from '@/lib/env';
import { githubReadFetch } from './github-fetch.server';
import { appSigningKey } from './app-key.server';

// Octokit's per-request diagnostics are not a safe log boundary for credentials.
const quietLog = { debug() {}, info() {}, warn() {}, error() {} };

export function githubApp() {
  if (!env.GITHUB_APP_ID || !env.GITHUB_APP_PRIVATE_KEY) throw new Error('GITHUB_APP_NOT_CONFIGURED');
  return new App({ appId: env.GITHUB_APP_ID, privateKey: appSigningKey(env.GITHUB_APP_PRIVATE_KEY), log: quietLog, Octokit: Octokit.defaults({ log: quietLog, retry: { enabled: false }, throttle: { enabled: false }, request: { fetch: githubReadFetch } }) });
}

export async function installationClient(installationId: bigint) {
  return githubApp().getInstallationOctokit(Number(installationId));
}

// Reading metadata for a public repository does not prove installation membership.
// GitHub must grant a fresh token explicitly restricted to the persisted repository.
export async function scopedInstallationClient(installationId: bigint, externalRepositoryId: string, signal?: AbortSignal) {
  const id = Number(externalRepositoryId);
  if (!Number.isSafeInteger(id) || id <= 0 || String(id) !== externalRepositoryId) throw new Error('REPOSITORY_NOT_AUTHORIZED');
  const timeout = AbortSignal.timeout(5000);
  const { data } = await githubApp().octokit.request('POST /app/installations/{installation_id}/access_tokens', {
    installation_id: Number(installationId), repository_ids: [id],
    permissions: { contents: 'read', metadata: 'read' },
    request: { signal: signal ? AbortSignal.any([timeout, signal]) : timeout, retries: 0, fetch: githubReadFetch },
  });
  return new Octokit({ auth: data.token, log: quietLog, retry: { enabled: false }, throttle: { enabled: false }, request: { fetch: githubReadFetch } });
}
