import { NextRequest, NextResponse } from 'next/server';
import { env } from '@/lib/env';
import { requireWorkspace } from '@/server/authorization';
import { githubApp } from '@/features/github/github-app.server';
import { installationFailure } from '@/features/github/installation-errors';
import { createGitHubInstallationState } from '@/features/github/github-installation-state.server';
import { allowControlRequest, tooManyRequests } from '@/server/control-plane-limits';
export async function POST(request: NextRequest) {
  if (request.headers.get('origin') !== new URL(env.NEXT_PUBLIC_APP_URL).origin) return new Response(null, { status: 403 });
  const workspace = await requireWorkspace().catch(() => null);
  if (!workspace || workspace.role !== 'OWNER') return NextResponse.json({ message: 'Sign in as the workspace owner to connect GitHub.' }, { status: 403 });
  if (!allowControlRequest(workspace.organization.id)) return tooManyRequests();
  try {
    const { data } = await githubApp().octokit.rest.apps.getAuthenticated();
    if (!data?.slug) throw new Error('APP_UNAVAILABLE');
    const url = new URL('https://github.com/apps/' + encodeURIComponent(data.slug) + '/installations/new');
    url.searchParams.set('state', createGitHubInstallationState({ userId: workspace.user.id, organizationId: workspace.organization.id }, env.AUTH_SECRET));
    return NextResponse.json({ url: url.toString() });
  } catch (error) {
    const { status, body } = installationFailure(error);
    return NextResponse.json(body, { status });
  }
}
