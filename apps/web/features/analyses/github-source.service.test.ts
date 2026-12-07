import { describe, expect, it, vi } from 'vitest';
import { retrievePinnedJavaScriptSource, SOURCE_LIMITS } from './github-source.service';

const treeId = 'b'.repeat(40);
const blobId = 'c'.repeat(40);
const entry = { path: 'src/app.ts', type: 'blob', mode: '100644', sha: blobId, size: 9 };
function client(tree: unknown[]) {
  return { rest: { repos: { get: vi.fn().mockResolvedValue({ data: { id: 42 } }) }, git: {
    getCommit: vi.fn().mockResolvedValue({ data: { sha: 'a'.repeat(40), tree: { sha: treeId } } }),
    getTree: vi.fn().mockResolvedValue({ data: { tree, sha: treeId } }),
    getBlob: vi.fn().mockResolvedValue({ data: { sha: blobId, encoding: 'base64', content: Buffer.from('debugger;').toString('base64') } }),
  } } };
}

describe('retrievePinnedJavaScriptSource', () => {
  const input = { owner: 'acme', repository: 'doctor', expectedRepositoryId: '42', commitSha: 'a'.repeat(40) };

  it('uses the persisted commit SHA and filters generated, dependency, symlink, and oversized files', async () => {
    const api = client([entry, ...['node_modules/x.ts', 'dist/app.js', '.git/config.js', '../bad.js', '/bad.js', 'types.d.cts'].map(path => ({ ...entry, path })), { ...entry, mode: '120000' }, { ...entry, size: SOURCE_LIMITS.fileBytes + 1 }]);
    const result = await retrievePinnedJavaScriptSource({ ...input, client: api });
    expect(api.rest.git.getCommit).toHaveBeenCalledWith(expect.objectContaining({ commit_sha: input.commitSha }));
    expect(api.rest.git.getTree).toHaveBeenCalledWith(expect.objectContaining({ tree_sha: treeId, recursive: '1' }));
    expect(result.skipped).toBe(1);
    expect(result.files.map((file) => file.path)).toEqual(['src/app.ts']);
    expect(api.rest.git.getBlob).toHaveBeenCalledTimes(1);
  });

  it('rejects a truncated tree and a repository whose current authorization changed', async () => {
    const truncated = client([]); truncated.rest.git.getTree.mockResolvedValue({ data: { truncated: true, tree: [], sha: treeId } });
    await expect(retrievePinnedJavaScriptSource({ ...input, client: truncated })).rejects.toMatchObject({ code: 'SOURCE_TREE_TRUNCATED' });
    const unauthorized = client([]); unauthorized.rest.repos.get.mockResolvedValue({ data: { id: 99 } });
    await expect(retrievePinnedJavaScriptSource({ ...input, client: unauthorized })).rejects.toMatchObject({ code: 'REPOSITORY_NOT_AUTHORIZED' });
  });

  it('converts GitHub API failures to a safe source retrieval failure', async () => {
    const api = client([]); api.rest.repos.get.mockRejectedValue(new Error('rate limited'));
    await expect(retrievePinnedJavaScriptSource({ ...input, client: api })).rejects.toMatchObject({ code: 'SOURCE_UNAVAILABLE' });
  });

  it('does not decode blobs without bounded size metadata and enforces the retrieval deadline', async () => {
    const missingSize = client([{ ...entry, size: undefined }]);
    await expect(retrievePinnedJavaScriptSource({ ...input, client: missingSize })).rejects.toMatchObject({ code: 'SOURCE_EMPTY' });
    const slow = client([]); slow.rest.repos.get.mockReturnValue(new Promise(() => {}));
    await expect(retrievePinnedJavaScriptSource({ ...input, client: slow, timeoutMs: 1 })).rejects.toMatchObject({ code: 'SOURCE_TIMEOUT' });
  });

  it('records GitHub rate limiting explicitly without exposing provider details', async () => {
    const api = client([]); api.rest.repos.get.mockRejectedValue({ status: 429, message: 'rate limit exceeded' });
    await expect(retrievePinnedJavaScriptSource({ ...input, client: api })).rejects.toMatchObject({ code: 'SOURCE_RATE_LIMITED' });
  });

  it('never fetches a blob if the commit identity differs', async () => {
    const api = client([entry]);
    api.rest.git.getCommit.mockResolvedValue({ data: { sha: 'd'.repeat(40), tree: { sha: treeId } } });
    await expect(retrievePinnedJavaScriptSource({ ...input, client: api })).rejects.toMatchObject({ code: 'SOURCE_UNAVAILABLE' });
    expect(api.rest.git.getTree).not.toHaveBeenCalled();
  });

  it('charges invalid responses against the file count and total-byte budgets', async () => {
    for (const size of [9, SOURCE_LIMITS.fileBytes]) {
      const api = client(Array.from({ length: SOURCE_LIMITS.files + 1 }, (_, i) => ({ ...entry, size, path: i + '.ts' })));
      api.rest.git.getBlob.mockResolvedValue({ data: { encoding: 'base64', content: '*', sha: blobId } });
      await expect(retrievePinnedJavaScriptSource({ ...input, client: api })).rejects.toMatchObject({ code: 'SOURCE_EMPTY' });
      expect(api.rest.git.getBlob).toHaveBeenCalledTimes(Math.min(SOURCE_LIMITS.files, Math.floor(SOURCE_LIMITS.totalBytes / size)));
    }
  });

  it.each([Buffer.from([255]), Buffer.from([0]), Buffer.from('// @generated code'), Buffer.from('/* DO NOT EDIT */')])('skips binary, malformed UTF-8 or generated blobs', async (bytes) => {
    const api = client([{ ...entry, size: bytes.length }]);
    api.rest.git.getBlob.mockResolvedValue({ data: { sha: blobId, content: bytes.toString('base64'), encoding: 'base64' } });
    await expect(retrievePinnedJavaScriptSource({ ...input, client: api })).rejects.toMatchObject({ code: 'SOURCE_EMPTY' });
  });
});
