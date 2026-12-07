import { beforeEach, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';
import { createGitHubInstallationState, verifyGitHubInstallationState } from '@/features/github/github-installation-state.server';
const m = vi.hoisted(() => ({ auth: vi.fn(), bind: vi.fn(), link: vi.fn(), app: vi.fn() }));
const origin = 'http://localhost:3000';
const secret = 'unit-test-only-signed-state-secret';
vi.mock('@/lib/env', () => ({ env:{NEXT_PUBLIC_APP_URL:'http://localhost:3000',AUTH_SECRET:'unit-test-only-signed-state-secret',GITHUB_APP_ID:'configured',GITHUB_APP_PRIVATE_KEY:'configured'} }));
vi.mock('@/server/authorization', () => ({ requireWorkspace:m.auth }));
vi.mock('@/features/github/bind-installation.server', () => ({bindInstallation:m.bind,linkExistingInstallation:m.link}));
vi.mock('@/features/github/github-app.server', () => ({githubApp:()=>({octokit:{rest:{apps:{getAuthenticated:m.app}}}})}));
import { POST as link } from './route';
import { POST as connect } from '../connect/route';
import { GET as callback } from '../callback/route';
const request=(o=origin)=>new NextRequest(origin+'/api/v1/github/installations/link?installation_id=untrusted',{method:'POST',headers:{origin:o,'x-code-doctor-action':'link'}});
beforeEach(()=>{ vi.resetAllMocks(); m.auth.mockResolvedValue({user:{id:'user'},organization:{id:'org'},role:'OWNER'}); });
it('fresh install: uses authenticated app slug, signs state and verifies it for the same workspace before binding',async()=>{
  m.app.mockResolvedValue({data:{slug:'code-doctor-dev'}});
  const res=await connect(request()); const {url}=await res.json(); const target=new URL(url);
  expect(target.origin+target.pathname).toBe('https://github.com/apps/code-doctor-dev/installations/new');
  const state=target.searchParams.get('state');
  expect(verifyGitHubInstallationState(state,{userId:'user',organizationId:'org'},secret)).toBe(true);
  const done=await callback(new NextRequest(origin+'/api/v1/github/installations/callback?installation_id=99&state='+state));
  expect(done.headers.get('location')).toContain('github=connected'); expect(m.bind).toHaveBeenCalledWith('user','org','99');
});
it('rejects callbacks with foreign or missing signed state',async()=>{
  const state=createGitHubInstallationState({userId:'user',organizationId:'other'},secret);
  for(const s of ['',state]) expect((await callback(new NextRequest(origin+'/callback?installation_id=99&state='+s))).status).toBe(403);
  expect(m.bind).not.toHaveBeenCalled();
});
it('existing install: ignores installation IDs supplied by the browser',async()=>{
  m.link.mockResolvedValue({id:'local',accountLogin:'owner'});
  expect((await link(request())).status).toBe(200);
  expect(m.link).toHaveBeenCalledWith('user','org',null);
});
it('only accepts an explicit same-origin request by an authenticated workspace owner',async()=>{
  expect((await link(request('https://other.example'))).status).toBe(403);
  m.auth.mockResolvedValueOnce({role:'MEMBER'}); expect((await link(request())).status).toBe(403);
  m.auth.mockRejectedValueOnce(new Error()); expect((await link(request())).status).toBe(401);
  expect(m.link).not.toHaveBeenCalled();
});
