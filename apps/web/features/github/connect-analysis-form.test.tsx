import { afterEach, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { ConnectAnalysisForm } from './connect-analysis-form';
const push = vi.hoisted(()=>vi.fn());
vi.mock('next/navigation',()=>({useRouter:()=>({push})}));
afterEach(() => { cleanup(); vi.unstubAllGlobals(); vi.clearAllMocks(); });
it('distinguishes failed reads from empty states, retries and preserves selection', async () => {
  let listReads = 0, repoReads = 0;
  vi.stubGlobal('fetch', vi.fn(async (url: string) => {
    if (url.endsWith('/installations')) return ++listReads === 1 ? new Response(null, { status: 503 }) : Response.json({ installations: [{ id: 'i', accountLogin: 'owner' }] });
    if (url.includes('repositories?')) return ++repoReads === 1 ? new Response(null, { status: 503 }) : Response.json({ repositories: [], nextCursor: null });
    throw new Error('Unexpected request');
  }));
  render(<ConnectAnalysisForm />);
  expect(await screen.findByRole('alert')).toHaveTextContent('Workspace connections could not be loaded');
  expect(screen.queryByText('No GitHub installation linked yet')).toBeNull();
  fireEvent.click(screen.getByRole('button', { name: 'Retry connections' }));
  expect(await screen.findByRole('button', { name: 'Retry repositories' })).toBeEnabled();
  expect(screen.queryByText(/No available repositories/)).toBeNull();
  fireEvent.click(screen.getByRole('button', { name: 'Retry repositories' }));
  expect(await screen.findByText(/No available repositories/)).toHaveAttribute('role','status');
  expect(screen.getByLabelText('GitHub installation')).toHaveValue('i');
  expect(screen.queryByRole('alert')).toBeNull();
});
it('recovers an empty dropdown with the verified workspace installation, then enables repository and branch selection', async () => {
  const calls = vi.fn(async (path: string) => {
    if (path === '/api/v1/github/installations') return Response.json({installations:[]});
    if (path.endsWith('/link')) return Response.json({installation:{id:'saved',accountLogin:'verified-owner'}});
    if (path.includes('/branches?')) return Response.json({branches:[{name:'main',commitSha:'a'.repeat(40)}],nextCursor:null});
    return Response.json({repositories:[{id:'repository',fullName:'owner/project',private:true}],nextCursor:null});
  });
  vi.stubGlobal('fetch', calls);
  render(<ConnectAnalysisForm />);
  await screen.findByText('No GitHub installation linked yet');
  fireEvent.click(screen.getByRole('button',{name:'Link my existing installation'}));
  await screen.findByRole('option',{name:'owner/project (private)'});
  expect(screen.getByLabelText('GitHub installation')).toHaveValue('saved');
  fireEvent.change(screen.getByLabelText('Repository'),{target:{value:'repository'}});
  await waitFor(()=>expect(screen.getByRole('button',{name:'Create analysis'})).toBeEnabled());
  expect(screen.getByLabelText('Branch')).toHaveValue('main');
  expect(calls).toHaveBeenCalledWith('/api/v1/github/installations/link', expect.objectContaining({method:'POST',headers:{'x-code-doctor-action':'link'}}));
});

it.each(['queue','run','busy'] as const)('explicit %s action uses a single saved run and never submits a browser SHA', async (mode) => {
  let release: (()=>void) | undefined;
  const calls = vi.fn(async (url: string, init?: RequestInit) => {
    if (url.endsWith('/installations')) return Response.json({installations:[{id:'i',accountLogin:'owner'}]});
    if (url.includes('repositories?')) return Response.json({repositories:[{id:'r',fullName:'owner/project'}],nextCursor:null});
    if (url.includes('branches?')) return Response.json({branches:[{name:'main',commitSha:'a'.repeat(40)}],nextCursor:null});
    if (url==='/api/v1/analyses') {
      expect(JSON.parse(String(init?.body))).toEqual({installationId:'i',repositoryId:'r',branch:'main'});
      await new Promise<void>(resolve => {release=resolve;});
      return Response.json({id:'persisted-id',status:'QUEUED'});
    }
    if (url==='/api/v1/analyses/persisted-id/process') return mode==='busy' ? Response.json({message:'Another analysis is active.'},{status:429}) : Response.json({status:'COMPLETED'});
    throw new Error('Unexpected request');
  });
  vi.stubGlobal('fetch',calls);
  render(<ConnectAnalysisForm/>);
  await screen.findByRole('option',{name:'owner/project'});
  fireEvent.change(screen.getByLabelText('Repository'),{target:{value:'r'}});
  const submit=screen.getByRole('button',{name: mode==='queue'?'Create analysis':'Create and run'});
  await waitFor(()=>expect(submit).toBeEnabled());
  fireEvent.click(submit); fireEvent.click(submit);
  await waitFor(()=>expect(release).toBeTypeOf('function'));
  release!();
  if (mode==='busy') {
    expect(await screen.findByRole('alert')).toHaveTextContent('Another analysis is active');
    expect(screen.getByRole('link',{name:'Open saved analysis'})).toHaveAttribute('href','/analyses/persisted-id');
    expect(submit).toBeDisabled();
  } else await waitFor(()=>expect(push).toHaveBeenCalledWith('/analyses/persisted-id'));
  expect(calls.mock.calls.filter(([url])=>url==='/api/v1/analyses')).toHaveLength(1);
  expect(calls.mock.calls.filter(([url])=>url.endsWith('/process'))).toHaveLength(mode==='queue'?0:1);
});

it('shows a failed link next to the installation controls', async () => {
  vi.stubGlobal('fetch', vi.fn(async (url:string)=>url.endsWith('/link') ?
    Response.json({message:'Check the private key formatting.'},{status:503}):Response.json({installations:[]})));
  render(<ConnectAnalysisForm/>);
  await screen.findByText('No GitHub installation linked yet');
  fireEvent.click(screen.getByRole('button',{name:'Link my existing installation'}));
  expect(await screen.findByRole('alert')).toHaveTextContent('Check the private key formatting');
  expect(screen.getByRole('region',{name:'Connect an installation'})).toContainElement(screen.getByRole('alert'));
});
