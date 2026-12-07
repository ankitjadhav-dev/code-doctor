import { beforeEach, expect, it, vi } from 'vitest';
const m = vi.hoisted(() => ({ account: vi.fn(), get: vi.fn(), member: vi.fn(), identity: vi.fn(), upsert: vi.fn(), profile: vi.fn(), personal: vi.fn(), org: vi.fn() }));
vi.mock('@code-doctor/database', () => ({ db: { account: { findFirst: m.account }, gitHubInstallation: { upsert: m.upsert } } }));
vi.mock('./github-fetch.server', () => ({ githubReadFetch: m.profile }));
vi.mock('./github-app.server', () => ({ githubApp: () => ({ octokit: { rest: { apps: { getInstallation: m.get, getUserInstallation: m.personal, getOrgInstallation: m.org } } }, getInstallationOctokit: () => ({ request: m.identity, rest: { orgs: { getMembershipForUser: m.member } } }) }) }));
import { bindInstallation, linkExistingInstallation } from './bind-installation.server';
beforeEach(() => {
  vi.resetAllMocks();
  m.account.mockResolvedValue({ providerAccountId: '42' });
  m.profile.mockResolvedValue({ ok: true, json: async () => ({id:42,login:'owner'}) });
  m.personal.mockResolvedValue({ data: { id: 9 } });
  m.get.mockResolvedValue({ data: { id: 9, account: { id: 42, login: 'owner' }, target_type: 'User' } });
});
it('links a pre-existing personal install without a callback or client-provided ID', async () => {
  m.upsert.mockResolvedValue({ id: 'local', accountLogin: 'owner' });
  await expect(linkExistingInstallation('user','tenant',null)).resolves.toEqual({ id:'local',accountLogin:'owner' });
  expect(m.personal).toHaveBeenCalledWith({username:'owner'});
  expect(m.get).toHaveBeenCalledWith({installation_id:9});
});
it('requires a matching stable identity during discovery and again at binding', async () => {
  m.profile.mockResolvedValueOnce({ ok:true,json:async()=>({id:99,login:'someone'}) });
  await expect(linkExistingInstallation('user','tenant',null)).rejects.toThrow('IDENTITY_UNAVAILABLE');
  expect(m.personal).not.toHaveBeenCalled();
  m.get.mockResolvedValue({data:{id:9,account:{id:99,login:'other'},target_type:'User'}});
  await expect(linkExistingInstallation('user','tenant',null)).rejects.toThrow('INSTALLATION_OWNER_REQUIRED');
  expect(m.upsert).not.toHaveBeenCalled();
});
it('never falls back to reassignment on a tenant uniqueness conflict', async () => {
  m.upsert.mockRejectedValue({ code:'P2002' });
  await expect(linkExistingInstallation('user','other-tenant',null)).rejects.toMatchObject({code:'P2002'});
  expect(m.upsert).toHaveBeenCalledTimes(1);
  expect(m.upsert.mock.calls[0]![0].update).not.toHaveProperty('organizationId');
});
it('rejects a suspended installation and malformed organization hints', async () => {
  await expect(linkExistingInstallation('user','tenant','https://github.com')).rejects.toThrow('INVALID_LOGIN');
  m.get.mockResolvedValue({data:{id:9,suspended_at:'today',account:{id:42,login:'owner'}}});
  await expect(linkExistingInstallation('user','tenant',null)).rejects.toThrow('INSTALLATION_UNAVAILABLE');
  expect(m.upsert).not.toHaveBeenCalled();
});
it('binds only the linked immutable account ID; never overwrites tenant ownership', async () => {
  await bindInstallation('user', 'tenant', '9');
  const [args] = m.upsert.mock.calls[0]!;
  expect(args.where).toEqual({ installationId: 9n, organizationId: 'tenant' });
  expect(args.update).not.toHaveProperty('organizationId');
});
it('rejects a different installation owner despite a valid callback', async () => {
  m.account.mockResolvedValue({ providerAccountId: '84' });
  await expect(bindInstallation('user', 'tenant', '9')).rejects.toThrow();
  expect(m.upsert).not.toHaveBeenCalled();
});
it.each([['active', 'admin', 42, true], ['active', 'member', 42, false], ['pending', 'admin', 42, false], ['active', 'admin', 43, false]])('checks live org membership: %s/%s/%i', async (state, role, id, ok) => {
  m.get.mockResolvedValue({ data: { id: 9, account: { id: 15, login: 'org' }, target_type: 'Organization' } });
  m.identity.mockResolvedValue({ data: { login: 'owner' } });
  m.member.mockResolvedValue({ data: { state, role, user: { id }, organization: { id: 15 } } });
  const result = bindInstallation('user', 'tenant', '9');
  if (ok) await result; else await expect(result).rejects.toThrow();
  expect(m.upsert).toHaveBeenCalledTimes(ok ? 1 : 0);
});
