import { db } from '@code-doctor/database';
import { githubApp } from './github-app.server';
import { githubReadFetch } from './github-fetch.server';

// Discover a single installation addressed to this identity, not every tenant of the App.
// A supplied organization login is a lookup hint only: bindInstallation always verifies
// the current linked identity and its live admin membership before saving anything.
export async function linkExistingInstallation(userId: string, organizationId: string, orgLogin: string | null) {
  if (orgLogin !== null && !/^[a-z0-9](?:[a-z0-9-]{0,37}[a-z0-9])?$/i.test(orgLogin)) throw new Error('INVALID_LOGIN');
  const app = githubApp();
  let installationId: number;
  if (orgLogin) {
    const { data } = await app.octokit.rest.apps.getOrgInstallation({ org: orgLogin });
    installationId = data.id;
  } else {
    const account = await db.account.findFirst({ where: { userId, provider: 'github' }, select: { providerAccountId: true } });
    if (!account || !/^[1-9]\d{0,15}$/.test(account.providerAccountId)) throw new Error('IDENTITY_REQUIRED');
    // Public identity metadata only. GitHub OAuth tokens are not used for repository access.
    const profile = await githubReadFetch('https://api.github.com/user/' + account.providerAccountId, { headers: { accept: 'application/vnd.github+json' } });
    if (!profile.ok) {
      if (profile.status === 429 || (profile.status === 403 && (profile.headers.get('x-ratelimit-remaining') === '0' || profile.headers.has('retry-after'))))
        throw Object.assign(new Error('IDENTITY_LOOKUP_LIMITED'), { status: 429 });
      throw new Error('IDENTITY_UNAVAILABLE');
    }
    const { id, login } = await profile.json();
    if (String(id) !== account.providerAccountId || typeof login !== 'string' || !/^[a-z0-9_-]{1,100}$/i.test(login)) throw new Error('IDENTITY_UNAVAILABLE');
    const { data } = await app.octokit.rest.apps.getUserInstallation({ username: login });
    installationId = data.id;
  }
  return bindInstallation(userId, organizationId, String(installationId));
}

// State authenticates the request, not the installation_id in the callback URL.
export async function bindInstallation(userId: string, organizationId: string, raw: string | null) {
  if (!raw || !/^[1-9]\d{0,15}$/.test(raw) || !Number.isSafeInteger(Number(raw))) throw new Error('INVALID_INSTALLATION');
  const account = await db.account.findFirst({ where: { userId, provider: 'github' }, select: { providerAccountId: true } });
  if (!account) throw new Error('IDENTITY_REQUIRED');
  const app = githubApp();
  const { data } = await app.octokit.rest.apps.getInstallation({ installation_id: Number(raw) });
  if (String(data.id) !== raw || data.suspended_at || !data.account || !('login' in data.account)) throw new Error('INSTALLATION_UNAVAILABLE');
  const target = data.account;
  if (data.target_type === 'Organization') {
    const client = await app.getInstallationOctokit(data.id);
    const identity = await client.request('GET /user/{account_id}', { account_id: Number(account.providerAccountId) });
    const { data: membership } = await client.rest.orgs.getMembershipForUser({ org: target.login, username: identity.data.login });
    if (membership.state !== 'active' || membership.role !== 'admin' || String(membership.user?.id) !== account.providerAccountId || membership.organization.id !== target.id) throw new Error('ADMIN_REQUIRED');
  } else if (data.target_type !== 'User' || String(target.id) !== account.providerAccountId) {
    throw new Error('INSTALLATION_OWNER_REQUIRED');
  }
  const installationId = BigInt(raw);
  const metadata = {
    accountLogin: target.login, suspendedAt: null,
    accountType: data.target_type === 'Organization' ? 'ORGANIZATION' as const : 'USER' as const,
    repositorySelection: data.repository_selection === 'all' ? 'ALL' as const : 'SELECTED' as const,
    permissions: data.permissions,
  };
  // Extended unique filter: a collision in another workspace fails closed, even on concurrent callbacks.
  return db.gitHubInstallation.upsert({
    where: { installationId, organizationId },
    create: { installationId, organizationId, ...metadata }, update: metadata,
    select: { id: true, accountLogin: true },
  });
}
