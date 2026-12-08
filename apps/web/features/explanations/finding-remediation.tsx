'use client';

import { useId, useState } from 'react';
import { Button } from '@/components/ui/button';
import type { Remediation } from './remediation';
import { useReviewRequest } from './use-review-request';

type Props = { analysisId: string; findingId: string; configured: boolean };
export function FindingRemediation(props: Props) {
  return <RemediationPanel key={props.analysisId + '/' + props.findingId} {...props} />;
}
function RemediationPanel({ analysisId, findingId, configured }: Props) {
  const label = useId();
  const [open, setOpen] = useState(false);
  const { result, consent, confirm, pending, blocked, retryHint, submit, error, dismissError } = useReviewRequest(
    `/api/v1/analyses/${encodeURIComponent(analysisId)}/findings/${encodeURIComponent(findingId)}/remediation`, 'share-finding-marker', data => {
      if (!data || typeof data !== 'object' || !('source' in data) ||
        (data.source !== 'gemini' && data.source !== 'builtin') || !('findingId' in data) || data.findingId !== findingId ||
        !('remediation' in data) || !data.remediation || typeof data.remediation !== 'object') throw new Error('Invalid response');
      const item = data.remediation as Partial<Remediation>;
      if (typeof item.suggestion !== 'string' || typeof item.language !== 'string' || typeof item.before !== 'string' ||
        (item.example !== null && typeof item.example !== 'string') ||
        (data.source === 'gemini' && item.question !== null && typeof item.question !== 'string') ||
        !Array.isArray(item.checks) || !item.checks.every(check => typeof check === 'string')) throw new Error('Invalid response');
      return { source: data.source, suggestion: item.suggestion, language: item.language, before: item.before,
        example: item.example, checks: item.checks, question: data.source === 'gemini' ? item.question : null };
    });
  if (!configured) return <p className="text-xs text-slate-500 dark:text-slate-400">Gemini remediation is off. The deterministic guidance above remains available.</p>;
  return <section aria-label="Finding-specific remediation" className="mt-4 border-t pt-3 text-sm dark:border-slate-700">
    {!open ? <Button type="button" variant="outline" size="sm" aria-expanded={false} onClick={() => setOpen(true)}>Explore a Gemini suggestion</Button> :
      result ? <div aria-live="polite" className="space-y-3">
        <h5 className="font-semibold">{result.source === 'builtin' ? 'Built-in remediation guidance' : 'Gemini AI-assisted suggestion · unverified'}</h5>
        {result.source === 'builtin' && <p className="text-sm text-slate-600 dark:text-slate-300">The AI provider is temporarily unavailable. These steps come from Code Doctor’s rule catalog.</p>}
        <p>{result.suggestion}</p>
        <div><p className="text-xs font-medium">Before · retained {result.language} marker</p><code className="mt-1 inline-block rounded border px-2 py-1 dark:border-slate-700">{result.before}</code></div>
        {result.example && <div><p className="text-xs font-medium">After · illustrative pattern, not a diff</p><pre className="mt-1 overflow-x-auto rounded bg-slate-950 p-3 text-xs text-slate-100"><code>{result.example}</code></pre></div>}
        <p className="text-xs text-slate-500 dark:text-slate-400">Only a syntax marker was retained, not the surrounding statement. No direct patch can be verified. No code was changed or executed.</p>
        {result.question && <p><strong>Gemini’s review question:</strong> {result.question}</p>}
        <div><h5 className="font-medium">Verify before changing code</h5><ol className="mt-1 list-decimal space-y-1 pl-5">{result.checks.map(text => <li key={text}>{text}</li>)}</ol></div>
      </div> :
      <div className="space-y-3">
        <p id={label} className="font-medium">Ask Gemini about this finding</p>
        <p className="text-xs leading-5 text-slate-600 dark:text-slate-300">Gemini selects a repair approach and verification steps and may propose a review question. No path, repository name, source line or credential is sent. This request shares the workspace’s one-per-minute AI allowance.</p>
        <label className="flex items-start gap-2 text-sm"><input type="checkbox" checked={consent} disabled={pending || blocked} onChange={e => confirm(e.target.checked)} className="mt-1" /><span>I consent to send this finding’s rule ID, severity, language and a known syntax marker (such as <code>catch</code>) to Google Gemini.</span></label>
        <div className="flex flex-wrap gap-2"><Button type="button" size="sm" aria-describedby={label} disabled={!consent || pending || blocked} onClick={submit}>{pending ? 'Requesting…' : 'Request suggestion'}</Button>
          <Button type="button" size="sm" variant="ghost" disabled={pending} onClick={() => { confirm(false); setOpen(false); dismissError(); }}>Dismiss</Button></div>
        {error && <p role="alert" className="text-rose-700 dark:text-rose-300">{error}</p>}
        {retryHint && <p role="status" className="text-xs text-slate-600 dark:text-slate-300">{retryHint}</p>}
      </div>}
  </section>;
}
