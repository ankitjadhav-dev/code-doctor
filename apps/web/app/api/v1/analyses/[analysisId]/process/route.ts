import { NextRequest, NextResponse } from 'next/server';
import { processQueuedAnalysis, ProcessingError } from '@/features/analyses/analysis-processing.service';
import { requireWorkspace } from '@/server/authorization';

export const maxDuration = 60;
export const runtime = 'nodejs';

export async function POST(request: NextRequest, { params }: { params: Promise<{ analysisId: string }> }) {
  const origin = request.headers.get('origin');
  if (origin && origin !== request.nextUrl.origin) {
    return NextResponse.json({ code: 'FORBIDDEN', message: 'Invalid request origin.' }, { status: 403 });
  }
  try {
    const { organization } = await requireWorkspace();
    const { analysisId } = await params;
    if (!/^[a-z\d_-]{1,128}$/i.test(analysisId)) return NextResponse.json({ code: 'NOT_FOUND' }, { status: 404 });
    const run = await processQueuedAnalysis(analysisId, organization.id);
    return NextResponse.json(run);
  } catch (error) {
    if (error instanceof ProcessingError) {
      const responses = {
        NOT_FOUND: [404, 'Analysis not found in this workspace.'],
        NOT_PROCESSABLE: [409, 'This analysis is no longer available to process. Refresh its status.'],
        BUSY: [429, 'Another analysis is active in this workspace. Try again shortly.'],
        RATE_LIMITED: [429, 'Workspace limit: six attempts per ten minutes. Please try again later.'],
      } as const;
      const [status, message] = responses[error.code];
      return NextResponse.json({ code: error.code, message }, { status });
    }
    if (error instanceof Error && ['UNAUTHENTICATED', 'FORBIDDEN'].includes(error.message)) {
      return NextResponse.json({ code: 'UNAUTHORIZED', message: 'Workspace access is required.' }, { status: error.message === 'FORBIDDEN' ? 403 : 401 });
    }
    return NextResponse.json({ code: 'PROCESSING_UNAVAILABLE', message: 'Processing is unavailable. Refresh to check the saved run state.' }, { status: 503 });
  }
}
