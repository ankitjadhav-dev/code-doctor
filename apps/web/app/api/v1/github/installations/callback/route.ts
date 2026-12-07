import { NextRequest, NextResponse } from 'next/server';
import { bindInstallation } from '@/features/github/bind-installation.server';
import { verifyGitHubInstallationState } from '@/features/github/github-installation-state.server';
import { env } from '@/lib/env';
import { requireWorkspace } from '@/server/authorization';

export async function GET(request: NextRequest) {
  try {
    const { user, organization, role } = await requireWorkspace();
    if (role !== 'OWNER' || !verifyGitHubInstallationState(request.nextUrl.searchParams.get('state'), { userId: user.id, organizationId: organization.id }, env.AUTH_SECRET)) {
      return NextResponse.json({ code: 'INVALID_INSTALLATION_STATE', message: 'Restart the connection from your own workspace.' }, { status: 403 });
    }
    await bindInstallation(user.id, organization.id, request.nextUrl.searchParams.get('installation_id'));
    return NextResponse.redirect(new URL('/analyses/new?github=connected', env.NEXT_PUBLIC_APP_URL));
  } catch {
    return NextResponse.redirect(new URL('/analyses/new?github=unverified', env.NEXT_PUBLIC_APP_URL));
  }
}
