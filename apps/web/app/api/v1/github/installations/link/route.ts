import { NextRequest, NextResponse } from 'next/server';
import { linkExistingInstallation } from '@/features/github/bind-installation.server';
import { env } from '@/lib/env';
import { requireWorkspace } from '@/server/authorization';
import { allowControlRequest, tooManyRequests } from '@/server/control-plane-limits';
import { installationFailure } from '@/features/github/installation-errors';

export async function POST(request: NextRequest) {
  // No callback or browser-supplied installation ID in this path. Only explicit same-origin POST.
  if (request.headers.get('origin') !== new URL(env.NEXT_PUBLIC_APP_URL).origin || request.headers.get('x-code-doctor-action') !== 'link') return NextResponse.json({ code: 'ORIGIN', message: 'Open Code Doctor at its configured application URL and try linking again.' }, { status: 403 });
  const workspace = await requireWorkspace().catch(() => null);
  if (!workspace) return NextResponse.json({ message: 'Sign in again to link an installation.' }, { status: 401 });
  if (workspace.role !== 'OWNER') return NextResponse.json({ message: 'Only the workspace owner can link installations.' }, { status: 403 });
  if (!allowControlRequest(workspace.organization.id)) return tooManyRequests();
  if (!env.GITHUB_APP_ID || !env.GITHUB_APP_PRIVATE_KEY) return NextResponse.json({ message: 'Configure the GitHub App ID and private key on the server.' }, { status: 503 });
  try {
    const installation = await linkExistingInstallation(workspace.user.id, workspace.organization.id, request.nextUrl.searchParams.get('organizationLogin'));
    return NextResponse.json({ installation });
  } catch (error) {
    const { status, body } = installationFailure(error);
    return NextResponse.json(body, { status });
  }
}
