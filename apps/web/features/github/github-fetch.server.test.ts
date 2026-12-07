// @vitest-environment node
import { afterEach, expect, it, vi } from 'vitest';
import { githubReadFetch } from './github-fetch.server';

afterEach(() => vi.unstubAllGlobals());

it('forces uncached non-redirecting fetch and rejects arbitrary origins before network I/O', async () => {
  const network = vi.fn().mockResolvedValue(new Response('{"ok":true}', { headers: { 'content-type': 'application/json' } }));
  vi.stubGlobal('fetch', network);
  await expect(githubReadFetch('https://github.example/repos/other')).rejects.toThrow('GITHUB_ORIGIN_REJECTED');
  expect(network).not.toHaveBeenCalled();
  expect(await (await githubReadFetch('https://api.github.com/repos/example/demo')).json()).toEqual({ ok: true });
  expect(network).toHaveBeenCalledWith(expect.anything(), expect.objectContaining({ cache: 'no-store', redirect: 'error' }));
});

it('bounds decoded body bytes even without a content length', async () => {
  vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response(new Uint8Array(240 * 1024 + 1))));
  await expect(githubReadFetch('https://api.github.com/repos/example/demo/git/blobs/id')).rejects.toThrow('GITHUB_RESPONSE_TOO_LARGE');
});
