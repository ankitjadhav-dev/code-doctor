import { db } from '@code-doctor/database';
import { installationClient, scopedInstallationClient } from './github-app.server';

const PAGE_SIZE = 50;
const MAX_PAGE = 100;
type AuthorizedRepository = { id: string; name: string; fullName: string; defaultBranch: string | null; private: boolean; archived: boolean };
function decodeCursor(cursor?: string | null) {
  if (cursor == null) return 1;
  if (!/^[A-Za-z0-9_-]{8,11}$/.test(cursor)) return null;
  try {
    const value = Buffer.from(cursor, 'base64url').toString('utf8');
    if (!/^page:[1-9]\d*$/.test(value)) return null;
    const page = Number(value.slice('page:'.length));
    return Number.isSafeInteger(page) && page <= MAX_PAGE && encodeCursor(page) === cursor ? page : null;
  } catch { return null; }
}
function encodeCursor(page: number) { return Buffer.from(`page:${page}`).toString('base64url'); }
function nextPage(link: string | undefined) {
  const nextLink = link?.split(',').find((entry) => /rel="next"/.test(entry));
  const match = nextLink?.match(/[?&]page=(\d+)/);
  return match?.[1] ? Number(match[1]) : null;
}
async function authorizedInstallation(organizationId: string, installationId: string) { const installation = await db.gitHubInstallation.findFirst({ where: { id: installationId, organizationId, suspendedAt: null } }); if (!installation) throw new Error('INSTALLATION_NOT_FOUND'); return installation; }

export async function listAuthorizedRepositories(organizationId: string, installationId: string, cursor?: string | null) {
  const page = decodeCursor(cursor); if (!page) throw new Error('INVALID_CURSOR');
  const installation = await authorizedInstallation(organizationId, installationId); const client = await installationClient(installation.installationId);
  const response = await client.rest.apps.listReposAccessibleToInstallation({ per_page: PAGE_SIZE, page });
  const repositories: AuthorizedRepository[] = response.data.repositories.filter((repo) => !repo.disabled).map((repo) => ({ id: String(repo.id), name: repo.name, fullName: repo.full_name, defaultBranch: repo.default_branch ?? null, private: repo.private, archived: repo.archived }));
  const next = nextPage(response.headers.link);
  return { repositories, nextCursor: next && next <= MAX_PAGE ? encodeCursor(next) : null };
}

export async function listBranches(organizationId: string, installationId: string, repositoryId: string, cursor?: string | null) {
  const page = decodeCursor(cursor); if (!page) throw new Error('INVALID_CURSOR');
  const repository = await db.repository.findFirst({ where: { id: repositoryId, organizationId, githubInstallationId: installationId } });
  if (!repository || !repository.ownerLogin) throw new Error('REPOSITORY_NOT_FOUND');
  const installation = await authorizedInstallation(organizationId, installationId);
  const client = await scopedInstallationClient(installation.installationId, repository.externalId);
  const remote = await client.rest.repos.get({ owner: repository.ownerLogin, repo: repository.name });
  if (String(remote.data.id) !== repository.externalId || remote.data.archived || remote.data.disabled) throw new Error('REPOSITORY_NOT_AUTHORIZED');
  const response = await client.rest.repos.listBranches({ owner: repository.ownerLogin, repo: repository.name, per_page: PAGE_SIZE, page });
  const next = nextPage(response.headers.link);
  return { branches: response.data.map((branch) => ({ name: branch.name, commitSha: branch.commit.sha })), nextCursor: next && next <= MAX_PAGE ? encodeCursor(next) : null };
}

export async function syncRepository(organizationId: string, installationId: string, repository: AuthorizedRepository) {
  if (repository.archived) throw new Error('REPOSITORY_NOT_AUTHORIZED');
  const [ownerLogin, name] = repository.fullName.split('/');
  if (!ownerLogin || !name) throw new Error('INVALID_REPOSITORY');
  return db.repository.upsert({ where: { organizationId_provider_externalId: { organizationId, provider: 'GITHUB', externalId: repository.id } }, create: { organizationId, provider: 'GITHUB', externalId: repository.id, name, fullName: repository.fullName, ownerLogin, defaultBranch: repository.defaultBranch, isPrivate: repository.private, isArchived: repository.archived, githubInstallationId: installationId, lastSyncedAt: new Date() }, update: { name, fullName: repository.fullName, ownerLogin, defaultBranch: repository.defaultBranch, isPrivate: repository.private, isArchived: repository.archived, githubInstallationId: installationId, lastSyncedAt: new Date() } });
}
