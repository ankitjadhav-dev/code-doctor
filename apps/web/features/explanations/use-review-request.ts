'use client';

import { useEffect, useRef, useState } from 'react';

// Shared only within this browser tab; retains endpoint keys while promises are
// unsettled, never provider data. Closing and reopening a finding must not pay twice.
const inFlight = new Set<string>();

function retryTime(value: string | null) {
  if (!value) return null;
  const now = Date.now();
  const until = /^\d+$/.test(value) ? now + Number(value) * 1000 : Date.parse(value);
  if (!Number.isSafeInteger(until) || until <= now || !Number.isFinite(new Date(until).valueOf())) return null;
  return { until, seconds: Math.ceil((until - now) / 1000) };
}

function fallback(status: number) {
  switch (status) {
    case 401: return 'Sign in again to request this review.';
    case 403: return 'Review consent or workspace access could not be verified.';
    case 404: return 'This report or finding is not available in your workspace.';
    case 409: return 'This report does not have eligible completed findings for this request.';
    case 429: return 'Too many AI requests. Please wait before trying again.';
    case 504: return 'The review timed out. Your deterministic findings are unchanged.';
    default: return 'The review service is unavailable. Your deterministic findings are unchanged.';
  }
}

// Display application-level categories, never arbitrary message text from an
// intermediary (which could be a provider error, stack trace, or secret).
const diagnostics: Record<string, string> = {
  AI_RATE_LIMIT: 'Gemini is rate limited. Wait before requesting again.',
  AI_TIMEOUT: 'Gemini timed out. Your deterministic findings are unchanged.',
  AI_CANCELLED: 'The review was interrupted. Nothing was applied.',
  AI_CONFIGURATION: 'Gemini is not ready in this deployment. Use your deterministic report, or ask the administrator to check the model and API key access.',
  AI_OUTPUT_LIMIT: 'The reply exceeded the review limits and was discarded.',
  AI_BLOCKED: 'Gemini declined this request. Use the deterministic guidance in your report.',
  AI_RULE_MISMATCH: 'The reply did not match the recorded findings and was discarded.',
  AI_INVALID_REPLY: 'The reply could not be validated and was discarded.',
  AI_UNAVAILABLE: 'Gemini is temporarily unavailable. Your deterministic findings are still available.',
  REVIEW_UNAVAILABLE: 'The optional review is unavailable. Your deterministic findings are still available.',
};

export function useReviewRequest<T>(
  endpoint: string, scope: 'share-rule-counts' | 'share-finding-marker',
  decode: (value: unknown) => T,
) {
  const [consent, setConsent] = useState(false);
  const [pending, setPending] = useState(false);
  const [result, setResult] = useState<T | null>(null);
  const [error, setError] = useState('');
  const [retryUseful, setRetryUseful] = useState(true);
  const [retry, setRetry] = useState<ReturnType<typeof retryTime>>(null);
  const authorized = useRef(false);

  useEffect(() => {
    if (!retry) return;
    let timer: ReturnType<typeof setTimeout>;
    function unlock() {
      const remaining = retry!.until - Date.now();
      if (remaining > 0) timer = setTimeout(unlock, Math.min(remaining, 2147483647));
      else setRetry(null);
    }
    unlock();
    return () => clearTimeout(timer);
  }, [retry]);

  function confirm(checked: boolean) {
    authorized.current = checked;
    setConsent(checked);
  }
  async function submit() {
    if (!authorized.current || pending || retry || result !== null) return;
    confirm(false); // Consume this click's permission synchronously, before React renders.
    if (inFlight.has(endpoint)) {
      setError('An identical request is still in progress. No second request was sent.');
      return;
    }
    inFlight.add(endpoint);
    setPending(true);
    setError('');
    setRetryUseful(true);
    try {
      const response = await fetch(endpoint, {
        method: 'POST', headers: { 'x-code-doctor-consent': scope }, cache: 'no-store', redirect: 'error',
      });
      if (!response.ok) {
        setRetry(retryTime(response.headers.get('retry-after')));
        const body: unknown = await response.json().catch(() => null);
        const envelope = body && typeof body === 'object' ? body : {};
        const rawCode = 'code' in envelope ? envelope.code : null;
        const missingKey = !rawCode && response.status === 503 && 'message' in envelope &&
          typeof envelope.message === 'string' && envelope.message.startsWith('Gemini is not configured.');
        const code = missingKey ? 'AI_CONFIGURATION' : rawCode;
        setRetryUseful(code !== 'AI_CONFIGURATION' && code !== 'AI_BLOCKED');
        setError(typeof code === 'string' && Object.hasOwn(diagnostics, code) ? diagnostics[code]! : fallback(response.status));
        return;
      }
      try { setResult(decode(await response.json())); }
      catch { setError('The service returned an unreadable or mismatched review. Your report was not changed.'); }
    } catch {
      setError('The review service could not be reached. This request will not be retried automatically.');
    } finally {
      inFlight.delete(endpoint);
      setPending(false);
    }
  }
  const retryHint = retry
    ? `Server wait: ${retry.seconds} second${retry.seconds === 1 ? '' : 's'}. You can request again after ${new Date(retry.until).toLocaleTimeString()}.`
    : error && retryUseful ? 'Check the consent box again if you choose to make another request.' : '';
  return { result, error, dismissError: () => setError(''), consent, confirm, pending, blocked: Boolean(retry), retryHint, submit };
}
