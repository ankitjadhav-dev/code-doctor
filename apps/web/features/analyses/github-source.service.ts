const SHA = /^[a-f0-9]{40}$/i;
const SOURCE_EXTENSIONS = /\.(?:[cm]?[jt]s|[jt]sx)$/i;
const EXCLUDED_DIRECTORIES = new Set(['node_modules', 'vendor', 'dist', 'build', 'coverage', 'generated', '__generated__']);
export const SOURCE_LIMITS = { files: 200, fileBytes: 128 * 1024, totalBytes: 2 * 1024 * 1024, treeEntries: 10_000, timeoutMs: 20_000 };
type TreeEntry = { path?: string; type?: string; mode?: string; sha?: string; size?: number };
type Request = { owner: string; repo: string; request: { signal: AbortSignal } };
type Response<T> = Promise<{ data: T }>;
type GitHubClient = {
  rest: {
    repos: { get(input: Request): Response<{ id: number; archived?: boolean; disabled?: boolean }> };
    git: {
      getCommit(input: Request & { commit_sha: string }): Response<{ sha: string; tree: { sha: string } }>;
      getTree(input: Request & { tree_sha: string; recursive: '1' }): Response<{ sha: string; truncated?: boolean; tree: TreeEntry[] }>;
      getBlob(input: Request & { file_sha: string }): Response<{ sha: string; content: string; encoding: string }>;
    };
  };
};
export type RetrievedSource = { path: string; content: string };

export class SourceRetrievalError extends Error {
  constructor(public readonly code: 'REPOSITORY_NOT_AUTHORIZED' | 'SOURCE_EMPTY' | 'SOURCE_TREE_TRUNCATED' | 'SOURCE_RATE_LIMITED' | 'SOURCE_TIMEOUT' | 'SOURCE_UNAVAILABLE', message: string) { super(message); }
}

function eligible(entry: TreeEntry): entry is TreeEntry & { path: string; sha: string } {
  if (entry.type !== 'blob' || !['100644', '100755'].includes(entry.mode ?? '') || !entry.sha || !SHA.test(entry.sha)) return false;
  const path = entry.path;
  if (!path || path.length > 512 || !SOURCE_EXTENSIONS.test(path) || /(?:\.min|\.generated)\.[^.]+$|\.d\.[cm]?ts$/i.test(path)) return false;
  if (/[\\:\u202A-\u202E\u2066-\u2069]/u.test(path) || Array.from(path).some((c) => c.charCodeAt(0) < 32 || c.charCodeAt(0) === 127)) return false;
  return !path.split('/').some((part) => !part || part.startsWith('.') || EXCLUDED_DIRECTORIES.has(part.toLowerCase()));
}

function decode(content: string, expectedBytes: number) {
  // GitHub wraps base64 at ~60 chars; permit whitespace without accepting an
  // unlimited encoded response or forgiving Buffer's permissive decoder.
  const encodedLength = Math.ceil(expectedBytes / 3) * 4;
  if (typeof content !== 'string' || content.length > encodedLength * 1.05 + 4) return null;
  const encoded = content.replace(/[\r\n]/g, '');
  if (encoded.length !== encodedLength || !/^[A-Za-z0-9+/]*={0,2}$/.test(encoded)) return null;
  const bytes = Buffer.from(encoded, 'base64');
  if (bytes.length !== expectedBytes || bytes.some((b) => b === 127 || (b < 32 && b !== 9 && b !== 10 && b !== 12 && b !== 13))) return null;
  try { return new TextDecoder('utf-8', { fatal: true }).decode(bytes); } catch { return null; }
}

export async function retrievePinnedJavaScriptSource(input: { client: GitHubClient; owner: string; repository: string; expectedRepositoryId: string; commitSha: string; timeoutMs?: number }) {
  if (!SHA.test(input.commitSha)) throw new SourceRetrievalError('SOURCE_UNAVAILABLE', 'The saved commit identifier is invalid.');
  const controller = new AbortController();
  const timedOut = new SourceRetrievalError('SOURCE_TIMEOUT', 'Source retrieval exceeded the configured deadline.');
  const timeoutMs = Math.max(1, Math.min(SOURCE_LIMITS.timeoutMs, input.timeoutMs ?? SOURCE_LIMITS.timeoutMs));
  let timer: ReturnType<typeof setTimeout> | undefined;
  const timeout = new Promise<never>((_, reject) => { timer = setTimeout(() => { controller.abort(); reject(timedOut); }, timeoutMs); });
  const deadline = Date.now() + timeoutMs;
  async function bounded<T>(start: () => Promise<T>) {
    if (Date.now() >= deadline) throw timedOut;
    return Promise.race([start(), timeout]);
  }
  try {
    const base = { owner: input.owner, repo: input.repository, request: { signal: controller.signal } };
    const { repos, git } = input.client.rest;
    const remote = await bounded(() => repos.get(base));
    if (String(remote.data.id) !== input.expectedRepositoryId || remote.data.archived || remote.data.disabled) throw new SourceRetrievalError('REPOSITORY_NOT_AUTHORIZED', 'Repository access has changed.');
    const commit = await bounded(() => git.getCommit({ ...base, commit_sha: input.commitSha }));
    if (commit.data.sha !== input.commitSha || !SHA.test(commit.data.tree.sha)) throw new SourceRetrievalError('SOURCE_UNAVAILABLE', 'The requested commit could not be verified.');
    const tree = await bounded(() => git.getTree({ ...base, tree_sha: commit.data.tree.sha, recursive: '1' }));
    if (tree.data.sha !== commit.data.tree.sha) throw new SourceRetrievalError('SOURCE_UNAVAILABLE', 'The commit tree could not be verified.');
    if (tree.data.truncated || tree.data.tree.length > SOURCE_LIMITS.treeEntries) throw new SourceRetrievalError('SOURCE_TREE_TRUNCATED', 'The repository tree exceeds the supported inspection limit.');
    const files: RetrievedSource[] = [];
    let totalBytes = 0, skipped = 0, attempts = 0, reservedBytes = 0;
    for (const entry of tree.data.tree) {
      if (!eligible(entry)) continue;
      const size = entry.size;
      if (attempts >= SOURCE_LIMITS.files || typeof size !== 'number' || !Number.isSafeInteger(size) || size < 0 || size > SOURCE_LIMITS.fileBytes || reservedBytes + size > SOURCE_LIMITS.totalBytes) { skipped++; continue; }
      // Charge before retrieval: malformed/binary blobs also consume budget.
      attempts++; reservedBytes += size;
      const blob = await bounded(() => git.getBlob({ ...base, file_sha: entry.sha }));
      const text = blob.data.sha === entry.sha && blob.data.encoding === 'base64' ? decode(blob.data.content, size) : null;
      if (text === null || /^\s*(?:\/\/|\/\*)[^\n]{0,160}(?:@generated|DO NOT EDIT)/i.test(text.slice(0, 256))) { skipped++; continue; }
      totalBytes += size;
      files.push({ path: entry.path, content: text });
    }
    if (!files.length) throw new SourceRetrievalError('SOURCE_EMPTY', 'No supported JS/TS sources were available within the scan limits.');
    return { files, skipped, totalBytes };
  } catch (error) {
    if (error instanceof SourceRetrievalError) throw error;
    if (controller.signal.aborted) throw timedOut;
    const upstream = error as { status?: number; message?: string };
    if (upstream.status === 429 || (upstream.status === 403 && /rate limit/i.test(upstream.message ?? ''))) throw new SourceRetrievalError('SOURCE_RATE_LIMITED', 'GitHub rate-limited source retrieval.');
    if (upstream.status === 401 || upstream.status === 403 || upstream.status === 404) throw new SourceRetrievalError('REPOSITORY_NOT_AUTHORIZED', 'Repository or pinned commit is unavailable.');
    throw new SourceRetrievalError('SOURCE_UNAVAILABLE', 'GitHub source retrieval failed.');
  } finally {
    clearTimeout(timer);
    controller.abort();
  }
}
