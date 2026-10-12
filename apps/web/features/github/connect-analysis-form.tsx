'use client';

import { useEffect, useRef, useState } from 'react';
import { Github, LockKeyhole } from 'lucide-react';
import { Button } from '@/components/ui/button';

type Installation = { id: string; accountLogin: string };
type Repository = { id: string; fullName: string; defaultBranch: string | null; private: boolean };
type Branch = { name: string; commitSha: string };
type RepositoryResponse = { repositories: Repository[]; nextCursor: string | null };
type BranchResponse = { branches: Branch[]; nextCursor: string | null };

function mergeById<T extends { id: string }>(current: T[], next: T[]) {
  return [...current, ...next.filter((item) => !current.some((existing) => existing.id === item.id))];
}

function mergeBranches(current: Branch[], next: Branch[]) {
  return [...current, ...next.filter((item) => !current.some((existing) => existing.name === item.name))];
}

export function ConnectAnalysisForm() {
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
    fetch('/api/v1/github/installations')
      .then((response) => response.ok ? response.json() : Promise.reject())
      .then((data) => {
        setInstallations(data.installations);
        if (data.installations[0]) setInstallationId(data.installations[0].id);
      })
      .catch(() => setMessage('GitHub installations could not be loaded.'));
  }, []);

  async function loadRepositories(cursor: string | null, append: boolean) {
    if (!installationId) return;
    const requestId = ++repositoryRequest.current;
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
      if (requestId === repositoryRequest.current) setMessage('Authorized repositories could not be loaded.');
    } finally {
      if (requestId === repositoryRequest.current) setLoadingRepositories(false);
    }
  }

  async function loadBranches(cursor: string | null, append: boolean) {
    if (!installationId || !repositoryId) return;
    const requestId = ++branchRequest.current;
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
      if (requestId === branchRequest.current) setMessage('Branches could not be loaded.');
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
  }, [installationId]);

  useEffect(() => {
    branchRequest.current += 1;
    if (installationId && repositoryId) void loadBranches(null, false);
  }, [installationId, repositoryId]);

  async function connect() {
    const response = await fetch('/api/v1/github/installations/connect', { method: 'POST' });
    const data = await response.json();
    if (data.url) window.location.assign(data.url);
    else setMessage(data.message ?? 'GitHub App setup is required.');
  }

  async function submit() {
    const response = await fetch('/api/v1/analyses', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ installationId, repositoryId, branch }) });
    const data = await response.json();
    if (response.ok) window.location.assign(`/analyses/${data.id}`);
    else setMessage(data.message ?? 'Unable to queue analysis.');
  }

  return <div className="space-y-5">
    <label className="block"><span className="mb-2 block text-sm font-medium">GitHub installation</span><select className="h-11 w-full rounded-lg border bg-transparent px-3" value={installationId} onChange={(event) => setInstallationId(event.target.value)}><option value="">Select an installation</option>{installations.map((item) => <option key={item.id} value={item.id}>{item.accountLogin}</option>)}</select></label>
    {!installations.length && <Button type="button" onClick={connect}><Github size={16} />Connect GitHub</Button>}
    <label className="block"><span className="mb-2 block text-sm font-medium">Repository</span><select disabled={!installationId || loadingRepositories} className="h-11 w-full rounded-lg border bg-transparent px-3 disabled:opacity-50" value={repositoryId} onChange={(event) => setRepositoryId(event.target.value)}><option value="">{loadingRepositories ? 'Loading repositories…' : 'Select a repository'}</option>{repositories.map((item) => <option key={item.id} value={item.id}>{item.fullName}{item.private ? ' (private)' : ''}</option>)}</select></label>
    {repositoryCursor && <Button type="button" variant="outline" disabled={loadingRepositories} onClick={() => void loadRepositories(repositoryCursor, true)}>Load more repositories</Button>}
    <label className="block"><span className="mb-2 block text-sm font-medium">Branch</span><select disabled={!repositoryId || loadingBranches} className="h-11 w-full rounded-lg border bg-transparent px-3 disabled:opacity-50" value={branch} onChange={(event) => setBranch(event.target.value)}><option value="">{loadingBranches ? 'Loading branches…' : 'Select a branch'}</option>{branches.map((item) => <option key={item.name} value={item.name}>{item.name}</option>)}</select></label>
    {branchCursor && <Button type="button" variant="outline" disabled={loadingBranches} onClick={() => void loadBranches(branchCursor, true)}>Load more branches</Button>}
    <div className="flex gap-3 rounded-lg bg-slate-50 p-4 text-sm text-slate-600 dark:bg-slate-800/50 dark:text-slate-400"><LockKeyhole className="shrink-0 text-emerald-500" size={18} /><p>The server revalidates access and resolves the branch to a commit SHA before queuing. No source is downloaded or executed.</p></div>
    {message && <p role="alert" className="text-sm text-rose-600">{message}</p>}
    <Button disabled={!installationId || !repositoryId || !branch} onClick={submit}>Start analysis</Button>
  </div>;
}
