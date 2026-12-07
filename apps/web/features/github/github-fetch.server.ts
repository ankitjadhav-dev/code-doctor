// Octokit normally buffers a response before exposing its parsed JSON. Bound the
// decompressed body first, and never allow Next's persistent fetch cache to retain it.
export const githubReadFetch: typeof fetch = async (input, init) => {
  const url = new URL(input instanceof Request ? input.url : input.toString());
  if (url.origin !== 'https://api.github.com') throw new Error('GITHUB_ORIGIN_REJECTED');
  const limit = url.pathname.includes('/git/blobs/') ? 240 * 1024 : url.pathname.includes('/git/trees/') ? 4 * 1024 * 1024 : 512 * 1024;
  const signal = init?.signal;
  const timeout = AbortSignal.timeout(8000);
  const response = await fetch(input, { ...init, cache: 'no-store', redirect: 'error', signal: signal ? AbortSignal.any([signal, timeout]) : timeout });
  if (!response.body) return response;
  const reader = response.body.getReader();
  const chunks: Uint8Array[] = [];
  let size = 0;
  try {
    if (Number(response.headers.get('content-length')) > limit) throw new Error('GITHUB_RESPONSE_TOO_LARGE');
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      size += value.byteLength;
      if (size > limit) throw new Error('GITHUB_RESPONSE_TOO_LARGE');
      chunks.push(value);
    }
    return new Response(Buffer.concat(chunks, size), { status: response.status, statusText: response.statusText, headers: response.headers });
  } catch (error) {
    await reader.cancel().catch(() => {});
    throw error;
  } finally { reader.releaseLock(); }
};
