import { db } from '@code-doctor/database';
import { env } from '@/lib/env';
import { requireWorkspace } from '@/server/authorization';
import { geminiProvider } from '@/features/explanations/gemini.server';
import { buildBuiltinRemediation, buildRemediation, canonicalTokens, projectRemediation } from '@/features/explanations/remediation';
import { consented, reserveReview, resolveGuidance, reviewFailure, reviewJson as json } from '@/features/explanations/requests.server';

export const maxDuration = 60;
export async function POST(request: Request, { params }: { params: Promise<{ analysisId: string; findingId: string }> }) {
  if (!await consented(request, 'share-finding-marker')) return json({ message: 'This action requires specific consent to share the finding marker.' }, 403);
  let organizationId: string;
  try { organizationId = (await requireWorkspace()).organization.id; }
  catch { return json({ message: 'Workspace access is required.' }, 401); }
  try {
    const { analysisId, findingId } = await params;
    if ([analysisId, findingId].some(id => !/^[a-zA-Z0-9_-]{1,80}$/.test(id))) return json({ message: 'Finding not found.' }, 404);
    const finding = await db.finding.findFirst({
      where: { id: findingId, analysisRunId: analysisId, analysisRun: { organizationId, status: 'COMPLETED' } },
      select: { ruleId: true, severity: true, evidence: {
        // Historical evidence may include lines of source. Never even load an unrecognized excerpt.
        where: { excerpt: { in: canonicalTokens } }, orderBy: { id: 'asc' }, take: 1,
        select: { filePath: true, excerpt: true },
      } },
    });
    if (!finding) return json({ message: 'Finding not found in a completed workspace analysis.' }, 404);
    const fact = projectRemediation(finding);
    if (!fact) return json({ message: 'This finding lacks a supported retained marker. No evidence was shared.' }, 409);
    if (!env.GEMINI_API_KEY) return json({ code: 'AI_CONFIGURATION', message: 'Gemini is not configured. The deterministic report is unchanged.' }, 503);
    if (!await reserveReview(organizationId)) return json({ message: 'One AI request per workspace per minute. Try again shortly.' }, 429, true);
    const provider = geminiProvider(env.GEMINI_API_KEY, env.GEMINI_MODEL);
    const { source, value: remediation } = await resolveGuidance(request.signal,
      async () => buildRemediation(fact, await provider.remediate(fact, request.signal)),
      () => buildBuiltinRemediation(fact));
    return json({ source, findingId, remediation }, 200);
  } catch (error) { return reviewFailure(error); }
}
