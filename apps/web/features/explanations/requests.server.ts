import { NextResponse } from 'next/server';
import { db } from '@code-doctor/database';
import { env } from '@/lib/env';
import { ProviderFailure } from './gemini.server';

export function reviewJson(body: unknown, status: number, retry = false) {
  return NextResponse.json(body, { status, headers: { 'Cache-Control': 'private, no-store', ...(retry && { 'Retry-After': '60' }) } });
}
export async function consented(request: Request, scope: 'share-rule-counts' | 'share-finding-marker') {
  if (request.method !== 'POST' || request.headers.get('origin') !== new URL(env.NEXT_PUBLIC_APP_URL).origin ||
    request.headers.get('x-code-doctor-consent') !== scope) return false;
  const length = request.headers.get('content-length');
  if (length !== null && length !== '0') return false;
  // Next's Node adapter wraps even a bodyless incoming POST in a ReadableStream.
  // Check for EOF, not stream identity. Never parse, buffer, or trust client evidence.
  if (!request.body) return true;
  if (request.bodyUsed || request.body.locked) return false;
  const reader = request.body.getReader();
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    const timeout = new Promise<false>(resolve => { timer = setTimeout(() => resolve(false), 1500); });
    const empty = async () => {
      for (let i = 0; i < 8; i++) {
        const chunk = await reader.read();
        if (chunk.done) return true;
        if (chunk.value.byteLength !== 0) return false;
      }
      return false;
    };
    return await Promise.race([empty(), timeout]);
  } catch { return false; }
  finally {
    clearTimeout(timer);
    void reader.cancel().catch(() => {});
    reader.releaseLock();
  }
}
export async function reserveReview(organizationId: string) {
  // The same atomic workspace allowance applies to both provider endpoints, across instances.
  const now = new Date();
  const reserved = await db.organization.updateMany({
    where: { id: organizationId, OR: [{ explanationsRequestedAt: null }, { explanationsRequestedAt: { lte: new Date(+now - 60000) } }] },
    data: { explanationsRequestedAt: now },
  });
  return reserved.count === 1;
}

// Called only after consent, authorization, projection and a successful reservation.
// A rejected answer is not an outage: never turn a validation, binding or policy
// failure into a successful result. Never serve a fallback for an abandoned request.
export async function resolveGuidance<T>(
  signal: AbortSignal, generate: () => Promise<T>, builtIn: () => T,
) {
  if (signal.aborted) throw new ProviderFailure('cancelled');
  try {
    const value = await generate();
    if (signal.aborted) throw new ProviderFailure('cancelled');
    return { source: 'gemini' as const, value };
  } catch (error) {
    if (signal.aborted) throw new ProviderFailure('cancelled');
    if (!(error instanceof ProviderFailure)) throw error;
    const outage = error.kind === 'timeout' || (error.kind === 'unavailable' &&
      (error.reason === 'network' || (error.reason === 'upstream' &&
        error.httpStatus !== undefined && error.httpStatus >= 500 && error.httpStatus < 600)));
    if (!outage) throw error;
    console.warn('[Code Doctor: built-in guidance]', diagnostic(error)[0]);
    return { source: 'builtin' as const, value: builtIn() };
  }
}
// Only these static codes and messages cross the request boundary. In particular,
// never log arbitrary error names/messages, SDK errors, provider bodies or prompts.
function diagnostic(error: unknown) {
  if (error instanceof ProviderFailure) {
    switch (error.kind) {
      case 'limited': return ['AI_RATE_LIMIT', 429, 'Gemini is rate limited. Wait before trying again.', true] as const;
      case 'timeout': return ['AI_TIMEOUT', 504, 'Gemini did not finish within 45 seconds. Try again later.', true] as const;
      case 'cancelled': return ['AI_CANCELLED', 408, 'The request was interrupted. Request another review when ready.', false] as const;
    }
    switch (error.reason) {
      case 'access': case 'model': case 'request':
        return ['AI_CONFIGURATION', 503, 'Ask the administrator to check the configured model, key access and request settings.', false] as const;
      case 'token_limit': case 'size':
        return ['AI_OUTPUT_LIMIT', 502, 'The reply exceeded the output limit and was discarded. Try again later.', true] as const;
      case 'blocked':
        return ['AI_BLOCKED', 502, 'Gemini declined this request. Use the deterministic guidance for this finding.', false] as const;
      case 'binding':
        return ['AI_RULE_MISMATCH', 502, 'The reply did not match the requested findings and was discarded. Try again later.', true] as const;
      case 'json': case 'envelope': case 'schema':
        return ['AI_INVALID_REPLY', 502, 'The reply did not match the expected review format and was discarded. Try again later.', true] as const;
      case 'network': case 'upstream':
        return ['AI_UNAVAILABLE', 503, 'Gemini is temporarily unavailable. Try again later.', true] as const;
    }
  }
  return ['REVIEW_UNAVAILABLE', 503, 'The review could not be produced. Try again later.', false] as const;
}

export function reviewFailure(error: unknown) {
  const [code, status, advice, retry] = diagnostic(error);

  console.warn('[Code Doctor: review]', {
    code,
    status,
    kind: error instanceof ProviderFailure ? error.kind : 'unknown',
    reason: error instanceof ProviderFailure ? error.reason : 'unknown',
  });

  return reviewJson(
    { code, message: advice + ' Your deterministic report is unchanged.' },
    status,
    retry
  );
}
