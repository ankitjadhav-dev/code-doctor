import { beforeEach, describe, expect, it, vi } from 'vitest';

const installationFindFirst = vi.fn();
const repositoryFindFirst = vi.fn();
const repositoryUpsert = vi.fn();
const installationClient = vi.fn();

vi.mock('@code-doctor/database', () => ({ db: { gitHubInstallation: { findFirst: installationFindFirst }, repository: { findFirst: repositoryFindFirst, upsert: repositoryUpsert } } }));
vi.mock('./github-app.server', () => ({ installationClient, scopedInstallationClient: installationClient }));

const installation = { id: 'installation_1', organizationId: 'org_1', installationId: 101, suspendedAt: null };
const remoteRepository = { id: 42, name: 'doctor', full_name: 'acme/doctor', default_branch: 'main', private: true, archived: false, disabled: false };
const client = {
  rest: {
    apps: { listReposAccessibleToInstallation: vi.fn() },
    repos: { get: vi.fn(), listBranches: vi.fn() },
  },
};

describe('GitHub repository service', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    installationFindFirst.mockResolvedValue(installation);
    installationClient.mockResolvedValue(client);
  });

  it('scopes repository listing to the requested organization installation', async () => {
    installationFindFirst.mockResolvedValue(null);
    const { listAuthorizedRepositories } = await import('./github-repository.service');
    await expect(listAuthorizedRepositories('org_2', 'installation_1')).rejects.toThrow('INSTALLATION_NOT_FOUND');
    expect(installationClient).not.toHaveBeenCalled();
    expect(installationFindFirst).toHaveBeenCalledWith({ where: { id: 'installation_1', organizationId: 'org_2', suspendedAt: null } });
  });

  it('returns bounded repository pages and a cursor only while GitHub provides another page', async () => {
    client.rest.apps.listReposAccessibleToInstallation
      .mockResolvedValueOnce({ data: { repositories: [remoteRepository] }, headers: { link: '<https://api.github.com/installation/repositories?page=2>; rel="next"' } })
      .mockResolvedValueOnce({ data: { repositories: [] }, headers: {} });
    const { listAuthorizedRepositories } = await import('./github-repository.service');
    const first = await listAuthorizedRepositories('org_1', 'installation_1');
    expect(first.repositories).toEqual([{ id: '42', name: 'doctor', fullName: 'acme/doctor', defaultBranch: 'main', private: true, archived: false }]);
    expect(first.nextCursor).toBeTruthy();
    const second = await listAuthorizedRepositories('org_1', 'installation_1', first.nextCursor);
    expect(second.nextCursor).toBeNull();
    expect(client.rest.apps.listReposAccessibleToInstallation).toHaveBeenNthCalledWith(1, { per_page: 50, page: 1 });
    expect(client.rest.apps.listReposAccessibleToInstallation).toHaveBeenNthCalledWith(2, { per_page: 50, page: 2 });
  });

  it.each(['', 'not-base64', 'A'.repeat(2048), Buffer.from('page:12').toString('base64url') + '=', Buffer.from('page:02').toString('base64url'), Buffer.from('page:101').toString('base64url')])('rejects an invalid or excessive repository cursor', async (cursor) => {
    const { listAuthorizedRepositories } = await import('./github-repository.service');
    await expect(listAuthorizedRepositories('org_1', 'installation_1', cursor)).rejects.toThrow('INVALID_CURSOR');
    expect(installationClient).not.toHaveBeenCalled();
  });

  it('accepts the last supported page but never issues a cursor beyond it', async () => {
    client.rest.apps.listReposAccessibleToInstallation.mockResolvedValue({ data: { repositories: [] }, headers: { link: '<https://api.github.com/installation/repositories?page=101>; rel="next"' } });
    const { listAuthorizedRepositories } = await import('./github-repository.service');
    const result = await listAuthorizedRepositories('org_1', 'installation_1', Buffer.from('page:100').toString('base64url'));
    expect(result.nextCursor).toBeNull();
    expect(client.rest.apps.listReposAccessibleToInstallation).toHaveBeenCalledWith({ per_page: 50, page: 100 });
  });

  it('rejects a repository that is not attached to the installation before listing branches', async () => {
    repositoryFindFirst.mockResolvedValue(null);
    const { listBranches } = await import('./github-repository.service');
    await expect(listBranches('org_1', 'installation_1', 'repository_other')).rejects.toThrow('REPOSITORY_NOT_FOUND');
    expect(repositoryFindFirst).toHaveBeenCalledWith({ where: { id: 'repository_other', organizationId: 'org_1', githubInstallationId: 'installation_1' } });
    expect(installationClient).not.toHaveBeenCalled();
  });

  it.each(['not-base64', Buffer.from('page:101').toString('base64url')])('rejects an invalid or excessive branch cursor', async (cursor) => {
    const { listBranches } = await import('./github-repository.service');
    await expect(listBranches('org_1', 'installation_1', 'repository_1', cursor)).rejects.toThrow('INVALID_CURSOR');
    expect(repositoryFindFirst).not.toHaveBeenCalled();
  });

  it('rechecks current GitHub access before returning bounded branch pages', async () => {
    repositoryFindFirst.mockResolvedValue({ id: 'repository_1', organizationId: 'org_1', githubInstallationId: 'installation_1', externalId: '42', ownerLogin: 'acme', name: 'doctor' });
    client.rest.repos.get.mockResolvedValue({ data: remoteRepository });
    client.rest.repos.listBranches
      .mockResolvedValueOnce({ data: [{ name: 'main', commit: { sha: 'a'.repeat(40) } }], headers: { link: '<https://api.github.com/repos/acme/doctor/branches?page=2>; rel="next"' } })
      .mockResolvedValueOnce({ data: [], headers: {} });
    const { listBranches } = await import('./github-repository.service');
    const first = await listBranches('org_1', 'installation_1', 'repository_1');
    expect(installationClient).toHaveBeenCalledWith(101, '42');
    expect(first.branches).toEqual([{ name: 'main', commitSha: 'a'.repeat(40) }]);
    expect(first.nextCursor).toBeTruthy();
    const second = await listBranches('org_1', 'installation_1', 'repository_1', first.nextCursor);
    expect(second.nextCursor).toBeNull();
    expect(client.rest.repos.get).toHaveBeenCalledWith({ owner: 'acme', repo: 'doctor' });
    expect(client.rest.repos.listBranches).toHaveBeenNthCalledWith(1, { owner: 'acme', repo: 'doctor', per_page: 50, page: 1 });
  });

  it('rejects a repository that GitHub no longer authorizes', async () => {
    repositoryFindFirst.mockResolvedValue({ id: 'repository_1', externalId: '42', ownerLogin: 'acme', name: 'doctor' });
    client.rest.repos.get.mockResolvedValue({ data: { ...remoteRepository, id: 99 } });
    const { listBranches } = await import('./github-repository.service');
    await expect(listBranches('org_1', 'installation_1', 'repository_1')).rejects.toThrow('REPOSITORY_NOT_AUTHORIZED');
    expect(client.rest.repos.listBranches).not.toHaveBeenCalled();
  });

  it('synchronizes an authorized repository with its GitHub external ID', async () => {
    repositoryUpsert.mockResolvedValue({ id: 'repository_1' });
    const { syncRepository } = await import('./github-repository.service');
    await syncRepository('org_1', 'installation_1', { id: '42', name: 'doctor', fullName: 'acme/doctor', defaultBranch: 'main', private: true, archived: false });
    expect(repositoryUpsert).toHaveBeenCalledWith(expect.objectContaining({
      where: { organizationId_provider_externalId: { organizationId: 'org_1', provider: 'GITHUB', externalId: '42' } },
      create: expect.objectContaining({ organizationId: 'org_1', githubInstallationId: 'installation_1', externalId: '42' }),
    }));
  });
});
