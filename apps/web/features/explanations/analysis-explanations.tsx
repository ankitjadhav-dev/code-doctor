'use client';

import { Button } from '@/components/ui/button';
import type { Review } from './guidance';
import { useReviewRequest } from './use-review-request';

type Props = { analysisId: string; configured: boolean };
export function AnalysisExplanations(props: Props) {
  return <ReviewPanel key={props.analysisId} {...props} />;
}
function ReviewPanel({ analysisId, configured }: Props) {
  const { result: review, consent, confirm, pending, blocked, retryHint, submit, error } = useReviewRequest(
    `/api/v1/analyses/${encodeURIComponent(analysisId)}/explanations`, 'share-rule-counts', data => {
      if (!data || typeof data !== 'object' || !('source' in data) ||
        (data.source !== 'gemini' && data.source !== 'builtin') || !('summary' in data) || typeof data.summary !== 'string' ||
        !('recommendations' in data) || !Array.isArray(data.recommendations) || !data.recommendations.length ||
        !data.recommendations.every(item => item && typeof item === 'object' &&
          ['ruleId', 'title', 'why', 'first', 'then', 'example'].every(key => typeof item[key] === 'string') &&
          Number.isSafeInteger(item.count) && item.count > 0)) throw new Error('Invalid response');
      return { source: data.source, summary: data.summary, recommendations: data.recommendations as Review['recommendations'] };
    });
  return <section aria-labelledby="review-plan" className="rounded-2xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
    <p className="text-xs font-semibold uppercase tracking-widest text-cyan-700 dark:text-cyan-400">Optional guidance</p>
    <h2 id="review-plan" className="mt-2 text-lg font-semibold">Guided review</h2>
    {!review && <p className="mt-2 text-sm leading-6 text-slate-600 dark:text-slate-300">Gemini prioritizes recorded rule groups and selects a review approach. Explanations and examples come from a vetted rule catalog; they are not patches for your repository.</p>}
    {!configured ? <p className="mt-3 text-sm text-slate-500 dark:text-slate-400">AI is off in this deployment. Deterministic findings and scores do not require an AI key.</p> :
      review ? <div aria-live="polite">
        <h3 className="mt-3 font-semibold">{review.source === 'builtin' ? 'Built-in review guidance' : 'Gemini-assisted review'}</h3>
        {review.source === 'builtin' && <p className="mt-1 text-sm text-slate-600 dark:text-slate-300">The AI provider is temporarily unavailable. Code Doctor ordered these steps from its rule catalog.</p>}
        <p className="mt-3 text-sm">{review.summary}</p>
        <ol className="mt-4 space-y-3">{review.recommendations.map((item, i) => <li key={item.ruleId} className="rounded-lg border border-slate-200 p-3 dark:border-slate-700">
          <details open={i === 0}>
            <summary className="cursor-pointer text-sm font-semibold">{i + 1}. {item.title} · {item.count} {item.count === 1 ? 'finding' : 'findings'}</summary>
            <p className="mt-2 break-all font-mono text-xs text-slate-500 dark:text-slate-400">{item.ruleId}</p>
            <p className="mt-3 text-sm">{item.why}</p>
            <p className="mt-2 text-sm"><strong>First:</strong> {item.first}</p>
            <p className="mt-1 text-sm"><strong>Then:</strong> {item.then}</p>
            <p className="mt-3 text-xs text-slate-500 dark:text-slate-400">Illustrative example · not a patch for your repository</p>
            <pre className="mt-1 overflow-x-auto rounded-lg bg-slate-950 p-3 text-xs text-slate-100"><code>{item.example}</code></pre>
          </details>
        </li>)}</ol>
      </div> :
      <div>
        <label className="my-4 flex items-start gap-2 text-sm leading-5">
          <input type="checkbox" checked={consent} disabled={pending || blocked} onChange={(event) => confirm(event.target.checked)} className="mt-1" />
          I agree to send this run’s rule IDs, severities and counts to Google Gemini. This review request does not send source, paths, repository names or credentials in its prompt.
        </label>
        <Button size="sm" type="button" disabled={!consent || pending || blocked} onClick={submit}>{pending ? 'Preparing review…' : 'Generate review plan'}</Button>
        {error && <p role="alert" className="mt-2 text-sm text-rose-700 dark:text-rose-300">{error}</p>}
        {retryHint && <p role="status" className="mt-1 text-xs text-slate-600 dark:text-slate-300">{retryHint}</p>}
      </div>}
  </section>;
}
