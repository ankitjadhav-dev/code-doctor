import { NextRequest, NextResponse } from 'next/server';
import { createAnalysisSchema } from '@code-doctor/contracts';
import { createQueuedAnalysis } from '@/features/analyses/analysis-run.service';
import { requireWorkspace } from '@/server/authorization';
import { allowControlRequest, tooManyRequests } from '@/server/control-plane-limits';

export async function POST(request: NextRequest) {
  if (request.headers.get('origin') && request.headers.get('origin') !== request.nextUrl.origin) return new Response(null, { status: 403 });
  if (request.headers.get('content-type')?.split(';')[0] !== 'application/json') return new Response(null, { status: 415 });
  const workspace = await requireWorkspace().catch(() => null);
  if (!workspace) return NextResponse.json({ code: 'UNAUTHORIZED', message: 'Sign in first.' }, { status: 401 });
  if (!allowControlRequest(workspace.organization.id)) return tooManyRequests();
  try {
    const reader = request.body?.getReader();
    if (!reader) return new Response(null, { status: 400 });
    const chunks: Uint8Array[] = [];
    let bytes = 0;
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      bytes += value.length;
      if (bytes > 4096) { await reader.cancel(); return new Response(null, { status: 413 }); }
      chunks.push(value);
    }
    const parsed = createAnalysisSchema.safeParse(JSON.parse(Buffer.concat(chunks).toString('utf8')));
    if (!parsed.success) return NextResponse.json({ code: 'INVALID_REQUEST', message: 'Invalid analysis request.' }, { status: 400 });
    const run = await createQueuedAnalysis({ ...parsed.data, organizationId: workspace.organization.id, userId: workspace.user.id });
    return NextResponse.json({ id: run.id, status: run.status, branch: run.branch, commitSha: run.commitSha }, { status: 201 });
  } catch {
    return NextResponse.json({ code: 'ANALYSIS_REQUEST_FAILED', message: 'Could not verify this repository and branch. Refresh the selection and try again.' }, { status: 400 });
  }
}
