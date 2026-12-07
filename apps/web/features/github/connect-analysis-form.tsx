'use client';

import { useEffect, useRef, useState } from 'react';
import { Github, LockKeyhole } from 'lucide-react';
import { Button } from '@/components/ui/button';
import Link from 'next/link';
import { useRouter } from 'next/navigation';

type Installation = { id: string; accountLogin: string };
type Repository = { id: string; fullName: string; defaultBranch: string | null; private: boolean };
type Branch = { name: string; commitSha: string };
type RepositoryResponse = { repositories: Repository[]; nextCursor: string | null };
type BranchResponse = { branches: Branch[]; nextCursor: string | null };
const picker = 'h-11 w-full min-w-0 rounded-lg border border-slate-500 bg-white px-3 disabled:bg-slate-100 disabled:text-slate-600 dark:bg-slate-900 dark:disabled:bg-slate-800 dark:disabled:text-slate-400';

function mergeById<T extends { id: string }>(current: T[], next: T[]) {
  return [...current, ...next.filter((item) => !current.some((existing) => existing.id === item.id))];
}

function mergeBranches(current: Branch[], next: Branch[]) {
  return [...current, ...next.filter((item) => !current.some((existing) => existing.name === item.name))];
}

export function ConnectAnalysisForm() {
  const router = useRouter();
  const [busy, setBusy] = useState<'link' | 'install' | 'queue' | 'process' | null>(null);
  const [connectionError, setConnectionError] = useState('');
  const [createdRun, setCreatedRun] = useState('');
  const submitting = useRef(false);
  const [orgLogin, setOrgLogin] = useState('');
  const [loadingInstallations, setLoadingInstallations] = useState(true);
  const [refreshConnections, setRefreshConnections] = useState(0);
  const [listFailure, setListFailure] = useState<'connections' | 'repositories' | 'branches' | null>(null);
  const [notice, setNotice] = useState('');
  const [installations, setInstallations] = useState<Installation[]>([]);
  const [installationId, setInstallationId] = useState('');
  const [repositories, setRepositories] = useState<Repository[]>([]);
  const [repositoryId, setRepositoryId] = useState('');
  const [repositoryCursor, setRepositoryCursor] = useState<string | null>(null);
  const [branches, setBranches] = useState<Branch[]>([]);
  const [branch, setBranch] = useState('');
  const [branchCursor, setBranchCursor] = useState<string | null>(null);
  const [loadingRepositories, setLoadingRepositories] = useState(false);
  const [loadingBranches, setLoadingBranches] = useState(false);
  const [message, setMessage] = useState('');
  const repositoryRequest = useRef(0);
  const branchRequest = useRef(0);

  useEffect(() => {
    const controller = new AbortController();
    setLoadingInstallations(true); setListFailure(null);
    fetch('/api/v1/github/installations', { signal: controller.signal, cache: 'no-store' })
      .then((response) => response.ok ? response.json() : Promise.reject())
      .then((data) => {
        setInstallations(data.installations);
        if (data.installations[0]) setInstallationId(data.installations[0].id);
      })
      .catch(() => { if (!controller.signal.aborted) setListFailure('connections'); })
      .finally(() => { if (!controller.signal.aborted) setLoadingInstallations(false); });
    return () => controller.abort();
  }, [refreshConnections]);

  async function loadRepositories(cursor: string | null, append: boolean) {
    if (!installationId) return;
    const requestId = ++repositoryRequest.current;
    setListFailure(null);
    setLoadingRepositories(true);
    if (!append) {
      setRepositories([]);
      setRepositoryCursor(null);
    }
    try {
      const parameters = new URLSearchParams({ installationId });
      if (cursor) parameters.set('cursor', cursor);
      const response = await fetch(`/api/v1/github/repositories?${parameters}`);
      if (!response.ok) throw new Error('REQUEST_FAILED');
      const data = await response.json() as RepositoryResponse;
      if (requestId !== repositoryRequest.current) return;
      setRepositories((current) => append ? mergeById(current, data.repositories) : data.repositories);
      setRepositoryCursor(data.nextCursor);
      setMessage('');
    } catch {
      if (requestId === repositoryRequest.current) setListFailure('repositories');
    } finally {
      if (requestId === repositoryRequest.current) setLoadingRepositories(false);
    }
  }

  async function loadBranches(cursor: string | null, append: boolean) {
    if (!installationId || !repositoryId) return;
    const requestId = ++branchRequest.current;
    setListFailure(null);
    setLoadingBranches(true);
    if (!append) {
      setBranches([]);
      setBranchCursor(null);
      setBranch('');
    }
    try {
      const parameters = new URLSearchParams({ installationId });
      if (cursor) parameters.set('cursor', cursor);
      const response = await fetch(`/api/v1/github/repositories/${encodeURIComponent(repositoryId)}/branches?${parameters}`);
      if (!response.ok) throw new Error('REQUEST_FAILED');
      const data = await response.json() as BranchResponse;
      if (requestId !== branchRequest.current) return;
      setBranches((current) => append ? mergeBranches(current, data.branches) : data.branches);
      setBranch((current) => current || data.branches[0]?.name || '');
      setBranchCursor(data.nextCursor);
      setMessage('');
    } catch {
      if (requestId === branchRequest.current) setListFailure('branches');
    } finally {
      if (requestId === branchRequest.current) setLoadingBranches(false);
    }
  }

  useEffect(() => {
    repositoryRequest.current += 1;
    branchRequest.current += 1;
    setRepositoryId('');
    setBranches([]);
    setBranch('');
    setBranchCursor(null);
    if (installationId) void loadRepositories(null, false);
    else { setRepositories([]); setRepositoryCursor(null); setLoadingRepositories(false); setListFailure(current => current === 'connections' ? current : null); }
  }, [installationId]);

  useEffect(() => {
    branchRequest.current += 1;
    if (installationId && repositoryId) void loadBranches(null, false);
    else { setLoadingBranches(false); setBranches([]); setBranch(''); setBranchCursor(null); setListFailure(current => current === 'branches' ? null : current); }
  }, [installationId, repositoryId]);

  async function connect() {
    setBusy('install'); setNotice(''); setConnectionError('');
    try {
      const response = await fetch('/api/v1/github/installations/connect', { method: 'POST' });
      const data = await response.json();
      if (response.ok && data.url) window.location.assign(data.url);
      else setConnectionError(data.message ?? 'GitHub App setup is required.');
    } catch { setConnectionError('Could not start installation. Refresh and try again.'); }
    finally { setBusy(null); }
  }

  async function linkExisting(org?: string) {
    setBusy('link'); setConnectionError(''); setNotice('');
    try {
      const response = await fetch('/api/v1/github/installations/link' + (org ? '?' + new URLSearchParams({organizationLogin: org}) : ''), { method: 'POST', headers: { 'x-code-doctor-action': 'link' } });
      const data = await response.json();
      if (!response.ok) { setConnectionError(data.message ?? 'Could not verify your installation. Try installing the App first.'); return; }
      const linked: Installation = data.installation;
      setInstallations(current => mergeById(current, [linked]));
      if (installationId === linked.id) await loadRepositories(null, false);
      else setInstallationId(linked.id);
      setNotice('Installation verified. Select a repository below.');
    } catch { setConnectionError('Connection failed. Check your session and try again.'); }
    finally { setBusy(null); }
  }

  async function submit(runNow: boolean) {
    if (submitting.current || createdRun) return;
    submitting.current = true;
    setBusy('queue'); setMessage('');
    let detail = '';
    try {
      const response = await fetch('/api/v1/analyses', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ installationId, repositoryId, branch }) });
      const data = await response.json();
      if (!response.ok) { setMessage(data.message ?? 'Unable to queue analysis.'); return; }
      if (typeof data.id !== 'string' || !data.id) throw new Error('INVALID_RESPONSE');
      detail = '/analyses/' + encodeURIComponent(data.id);
      setCreatedRun(detail);
      if (runNow) {
        setBusy('process');
        // A user gesture, never a GET/render effect. The processing endpoint owns the
        // authorization, budget and atomic claim, exactly as for a manually queued run.
        const processing = await fetch('/api/v1' + detail + '/process', { method: 'POST' });
        if (!processing.ok) {
          const error = await processing.json();
          setMessage(error.message ?? 'Processing was not confirmed. Open the saved analysis to check its status.');
          return;
        }
      }
      router.push(detail);
    } catch {
      setMessage(detail ? 'Analysis saved. Processing could not be confirmed; check the saved status before retrying.' : 'Could not confirm creation. Check analysis history before trying again.');
    } finally { submitting.current = Boolean(detail); setBusy(null); }
  }

  return <div className="space-y-5">
    <section aria-label="Connect an installation" className="space-y-3 rounded-lg bg-slate-50 p-4 text-sm dark:bg-slate-800/50">
      <p className="font-semibold">{loadingInstallations ? 'Loading workspace connections…' : installations.length || listFailure === 'connections' ? 'Workspace connections' : 'No GitHub installation linked yet'}</p>
      <p>An installation is your permission on GitHub for Code Doctor to read selected repositories. Already installed it? Link it here without reinstalling or changing GitHub settings.</p>
      <div className="flex flex-wrap gap-2"><Button type="button" disabled={loadingInstallations || busy !== null} onClick={() => linkExisting()}><Github size={16} />{busy === 'link' ? 'Verifying…' : 'Link my existing installation'}</Button>
      <Button type="button" variant="outline" disabled={busy !== null} onClick={connect}>Install on GitHub</Button></div>
      <details><summary className="cursor-pointer">Link an existing GitHub organization installation</summary><div className="mt-3 flex flex-wrap items-end gap-2">
        <label className="min-w-0">Organization login<input className="mt-1 block w-full max-w-56 rounded border border-slate-500 bg-white p-2 dark:bg-slate-900" maxLength={39} value={orgLogin} onChange={e => setOrgLogin(e.target.value)} /></label>
        <Button variant="outline" disabled={busy !== null || !orgLogin.trim() || loadingInstallations} onClick={() => linkExisting(orgLogin.trim())}>Verify organization</Button></div><p className="mt-2">Requires an active GitHub organization owner and read-only Members permission. Personal installations do not need this permission.</p></details>
      {notice && <p role="status" className="text-emerald-700 dark:text-emerald-300">{notice}</p>}
      {connectionError && <p role="alert" className="rounded-lg border border-rose-300 bg-rose-50 p-3 text-rose-900 dark:border-rose-800 dark:bg-rose-950 dark:text-rose-100"><strong>GitHub connection:</strong> {connectionError}</p>}
    </section>
    <label className="block"><span className="mb-2 block text-sm font-medium">GitHub installation</span><select disabled={loadingInstallations || !installations.length || busy !== null || Boolean(createdRun)} aria-busy={loadingInstallations} className={picker} value={installationId} onChange={(event) => setInstallationId(event.target.value)}><option value="">Select an installation</option>{installations.map((item) => <option key={item.id} value={item.id}>{item.accountLogin}</option>)}</select></label>
    <label className="block"><span className="mb-2 block text-sm font-medium">Repository</span><select disabled={!installationId || loadingRepositories || !repositories.length || busy !== null || Boolean(createdRun)} aria-busy={loadingRepositories} className={picker} value={repositoryId} onChange={(event) => setRepositoryId(event.target.value)}><option value="">{loadingRepositories ? 'Loading repositories…' : 'Select a repository'}</option>{repositories.map((item) => <option key={item.id} value={item.id}>{item.fullName}{item.private ? ' (private)' : ''}</option>)}</select></label>
    {repositoryCursor && <Button type="button" variant="outline" disabled={loadingRepositories} onClick={() => void loadRepositories(repositoryCursor, true)}>Load more repositories</Button>}
    <label className="block"><span className="mb-2 block text-sm font-medium">Branch</span><select disabled={!repositoryId || loadingBranches || !branches.length || busy !== null || Boolean(createdRun)} aria-busy={loadingBranches} className={picker} value={branch} onChange={(event) => setBranch(event.target.value)}><option value="">{loadingBranches ? 'Loading branches…' : 'Select a branch'}</option>{branches.map((item) => <option key={item.name} value={item.name}>{item.name}</option>)}</select></label>
    {branchCursor && <Button type="button" variant="outline" disabled={loadingBranches} onClick={() => void loadBranches(branchCursor, true)}>Load more branches</Button>}
    {installationId && !loadingRepositories && !listFailure && !repositories.length && <p role="status" className="rounded-lg border border-dashed p-3 text-sm text-slate-700 dark:text-slate-300">No available repositories on this page. Check selected repository access in GitHub, or load the next page if available.</p>}
    {repositoryId && !loadingBranches && !listFailure && !branches.length && <p role="status" className="rounded-lg border border-dashed p-3 text-sm text-slate-700 dark:text-slate-300">No branches available. Check that the repository has a commit, or select another repository.</p>}
    {listFailure && <div className="space-y-2 rounded-lg border border-rose-300 bg-rose-50 p-3 text-sm text-rose-900 dark:border-rose-800 dark:bg-rose-950 dark:text-rose-100">
      <p role="alert">{listFailure === 'connections' ? 'Workspace connections could not be loaded.' : listFailure === 'repositories' ? 'Authorized repositories could not be loaded.' : 'Branches could not be loaded.'}</p>
      <Button type="button" size="sm" variant="outline" onClick={() => {
        if (listFailure === 'connections') setRefreshConnections(value => value + 1);
        else if (listFailure === 'repositories') void loadRepositories(repositoryCursor, Boolean(repositoryCursor));
        else void loadBranches(branchCursor, Boolean(branchCursor));
      }}>Retry {listFailure}</Button></div>}
    <div className="flex gap-3 rounded-lg bg-slate-50 p-4 text-sm text-slate-700 dark:bg-slate-800/50 dark:text-slate-300"><LockKeyhole className="shrink-0 text-emerald-500" size={18} /><p>Both actions pin the branch to a verified commit. Create and run starts a bounded scan now; Create analysis saves a queued run you can process later or cancel. Source is parsed, never executed.</p></div>
    {message && <p role="alert" className="rounded-lg border border-rose-300 bg-rose-50 p-3 text-sm text-rose-900 dark:border-rose-800 dark:bg-rose-950 dark:text-rose-100">{message}</p>}
    {createdRun && <div className="space-y-2 text-sm"><p role="status">{busy === 'process' ? 'Analysis saved. Processing the pinned commit…' : 'Analysis saved.'}</p><Link className="font-semibold text-cyan-700 underline dark:text-cyan-300" href={createdRun}>Open saved analysis</Link></div>}
    <fieldset disabled={busy !== null || Boolean(createdRun) || loadingRepositories || loadingBranches || !installationId || !repositoryId || !branch} className="flex flex-wrap gap-2 disabled:opacity-60"><legend className="sr-only">Create this analysis</legend>
      <Button type="button" onClick={() => submit(true)}>Create and run</Button>
      <Button type="button" variant="outline" onClick={() => submit(false)}>Create analysis</Button>
    </fieldset>
  </div>;
}
