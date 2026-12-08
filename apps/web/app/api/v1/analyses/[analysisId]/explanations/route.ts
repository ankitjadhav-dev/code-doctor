import { db } from '@code-doctor/database';
import { env } from '@/lib/env';
import { requireWorkspace } from '@/server/authorization';
import { buildBuiltinReview, buildReview, ruleFacts } from '@/features/explanations/guidance';
import { geminiProvider } from '@/features/explanations/gemini.server';
import { consented, reserveReview, resolveGuidance, reviewFailure, reviewJson as json } from '@/features/explanations/requests.server';

export const maxDuration = 60;

export async function POST(request: Request, { params }: { params: Promise<{ analysisId: string }> }) {
  if (!await consented(request, 'share-rule-counts'))
    return json({ message: 'Confirm sharing rule counts from this application first.' }, 403);
  let organizationId: string;
  try { organizationId = (await requireWorkspace()).organization.id; }
  catch { return json({ message: 'Workspace access is required.' }, 401); }
  const { analysisId } = await params;
  try {
    const run = await db.analysisRun.findFirst({
      where: { id: analysisId, organizationId },
      select: { status: true, findings: { select: { ruleId: true, severity: true }, orderBy: { id: 'asc' }, take: 500 } },
    });
    if (!run) return json({ message: 'Analysis not found.' }, 404);
    if (run.status !== 'COMPLETED') return json({ message: 'Complete the deterministic analysis first.' }, 409);
    const facts = ruleFacts(run.findings);
    if (!facts.length) return json({ message: 'No supported findings to explain.' }, 409);
    if (!env.GEMINI_API_KEY) return json({ code: 'AI_CONFIGURATION', message: 'Gemini is not configured. Your deterministic report is unchanged.' }, 503);
    if (!await reserveReview(organizationId)) return json({ message: 'One AI request per workspace per minute. Try again shortly.' }, 429, true);
    const provider = geminiProvider(env.GEMINI_API_KEY, env.GEMINI_MODEL);
    const { source, value } = await resolveGuidance(request.signal,
      async () => buildReview(facts, await provider.plan(facts, request.signal)),
      () => buildBuiltinReview(facts));
    return json({ source, ...value }, 200);
  } catch (error) {
    return reviewFailure(error);
  }
}
