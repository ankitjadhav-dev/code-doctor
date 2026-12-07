import { expect, it, vi } from 'vitest';

const { request, client } = vi.hoisted(() => ({ request: vi.fn(), client: vi.fn() }));
vi.mock('@/lib/env', () => ({ env: { GITHUB_APP_ID: 'test', GITHUB_APP_PRIVATE_KEY: 'test' } }));
vi.mock('./app-key.server', () => ({ appSigningKey: () => 'test' }));
vi.mock('octokit', () => ({ App: class { octokit = { request }; }, Octokit: class { static defaults() { return this; } constructor(options: unknown) { client(options); } } }));
import { scopedInstallationClient } from './github-app.server';

it('requires GitHub to grant repository-specific read-only access; does not fall back when refused', async () => {
  request.mockRejectedValueOnce(new Error('denied'));
  await expect(scopedInstallationClient(33n, '22')).rejects.toThrow('denied');
  expect(request).toHaveBeenCalledWith('POST /app/installations/{installation_id}/access_tokens', expect.objectContaining({ installation_id: 33, repository_ids: [22], permissions: { contents: 'read', metadata: 'read' } }));
  expect(client).not.toHaveBeenCalled();
  request.mockResolvedValueOnce({ data: { token: 'unit-test-token' } });
  await scopedInstallationClient(33n, '22');
  expect(client).toHaveBeenCalledWith(expect.objectContaining({ auth: 'unit-test-token' }));
});
