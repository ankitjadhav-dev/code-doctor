// @vitest-environment node
import { randomInt, randomUUID } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { db } from '@code-doctor/database';
import { requireIsolatedPostgres } from '@/test/isolated-postgres';
import { linkExistingInstallation } from './bind-installation.server';

const github = vi.hoisted(() => ({ profile: vi.fn(), getUserInstallation: vi.fn(), getInstallation: vi.fn() }));
vi.mock('./github-fetch.server', () => ({ githubReadFetch: github.profile }));
vi.mock('./github-app.server', () => ({ githubApp: () => ({ octokit: { rest: { apps: github } } }) }));

describe.skipIf(process.env.CODE_DOCTOR_POSTGRES_TEST !== '1')('Postgres installation ownership', () => {
  const tag = 'test-install-' + randomUUID();
  const userId = tag + '-user', orgA = tag + '-a', orgB = tag + '-b';
  const providerId = randomInt(1_000_000_000, 999_999_999_999);
  const installationId = randomInt(1_000_000_000, 999_999_999_999);
  let created = false;
  beforeAll(async () => {
    requireIsolatedPostgres();
    await db.$transaction(async tx => {
      await tx.user.create({ data: { id: userId, accounts: { create: { provider: 'github', type: 'oauth', providerAccountId: String(providerId) } } } });
      await tx.organization.createMany({ data: [orgA, orgB].map(id => ({ id, slug: id, name: 'Test fixture', ownerId: userId })) });
      await tx.membership.createMany({ data: [orgA, orgB].map(organizationId => ({ userId, organizationId, role: 'OWNER' as const })) });
    });
    created = true;
  });
  afterAll(async () => {
    try {
      if (created) await db.$transaction([
        db.organization.delete({ where: { id: orgA, slug: orgA, ownerId: userId } }),
        db.organization.delete({ where: { id: orgB, slug: orgB, ownerId: userId } }),
        db.user.delete({ where: { id: userId } }),
      ]);
    } finally { await db.$disconnect(); }
  });
  it('relinks the same installation in place and rejects another workspace without changing stored ownership', async () => {
    const target = { id: installationId, target_type: 'User', account: { id: providerId, login: 'fixture' }, permissions: { contents: 'read' }, repository_selection: 'selected' };
    github.profile.mockResolvedValue({ ok: true, json: async () => ({ id: providerId, login: 'fixture' }) });
    github.getUserInstallation.mockResolvedValue({ data: { id: installationId } });
    github.getInstallation.mockResolvedValue({ data: target });
    const first = await linkExistingInstallation(userId, orgA, null);
    expect(first).toMatchObject({ accountLogin: 'fixture' });
    github.getInstallation.mockResolvedValue({ data: { ...target, repository_selection: 'all' } });
    expect(await linkExistingInstallation(userId, orgA, null)).toEqual(first);
    // PostgreSQL's upsert guard matches no row for the other organization.
    await expect(linkExistingInstallation(userId, orgB, null)).rejects.toMatchObject({ code: 'P2025' });
    const installations = await db.gitHubInstallation.findMany({ where: { installationId: BigInt(installationId) }, select: { organizationId: true, id: true, repositorySelection: true } });
    expect(installations).toEqual([{ organizationId: orgA, id: first.id, repositorySelection: 'ALL' }]);
    expect(await db.gitHubInstallation.count({ where: { organizationId: orgB } })).toBe(0);
  });
});
