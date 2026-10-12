import { beforeEach, describe, expect, it, vi } from 'vitest';

const findMany = vi.fn();
const requireWorkspace = vi.fn();

vi.mock('@code-doctor/database', () => ({ db: { gitHubInstallation: { findMany } } }));
vi.mock('@/server/authorization', () => ({ requireWorkspace }));

describe('GET /api/v1/github/installations', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    requireWorkspace.mockResolvedValue({ organization: { id: 'org_current' } });
  });

  it('lists installations only through the current organization boundary', async () => {
    findMany.mockResolvedValue([{ id: 'installation_1', accountLogin: 'acme', accountType: 'Organization', repositorySelection: 'selected' }]);
    const { GET } = await import('./route');
    const response = await GET();
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ installations: [{ id: 'installation_1', accountLogin: 'acme', accountType: 'Organization', repositorySelection: 'selected' }] });
    expect(findMany).toHaveBeenCalledWith(expect.objectContaining({ where: { organizationId: 'org_current', suspendedAt: null } }));
  });
});
