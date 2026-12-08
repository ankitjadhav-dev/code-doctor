import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { AnalysisExplanations } from './analysis-explanations';
import { FindingRemediation } from './finding-remediation';

const panels = [
  { name: 'aggregate review', button: 'Generate review plan', fallbackTitle: 'Built-in review guidance',
    body: { summary: 'Review one console call.', recommendations: [{ count: 1, ruleId: 'javascript/no-console', title: 'Console call',
      why: 'Check the logging context.', first: 'Inspect the arguments.', then: 'Remove temporary output.', example: 'logger.info(message);' }] },
    setup: () => render(<AnalysisExplanations analysisId="run" configured />) },
  { name: 'finding remediation', button: 'Request suggestion', fallbackTitle: 'Built-in remediation guidance',
    body: { findingId: 'item', remediation: { before: 'console', language: 'TypeScript', suggestion: 'Remove temporary output.',
      example: 'logger.info(message);', question: 'Is this a provider-only question?', checks: ['Inspect the arguments.'] } }, setup: () => {
    const view = render(<FindingRemediation analysisId="run" findingId="item" configured />);
    fireEvent.click(screen.getByRole('button', { name: 'Explore a Gemini suggestion' }));
    return view;
  } },
];

afterEach(() => { cleanup(); vi.useRealTimers(); vi.unstubAllGlobals(); });
describe.each(panels)('$name request UX', ({ setup, button }) => {
  it('locks synchronously, including if the same panel is closed and reopened during a request', async () => {
    let finish!: (response: Response) => void;
    const fetcher = vi.fn(() => new Promise<Response>(resolve => { finish = resolve; }));
    vi.stubGlobal('fetch', fetcher);
    const view = setup();
    fireEvent.click(screen.getByRole('checkbox'));
    const go = screen.getByRole('button', { name: button });
    act(() => { go.click(); go.click(); });
    expect(fetcher).toHaveBeenCalledTimes(1);
    expect(screen.getByRole('checkbox')).not.toBeChecked();
    view.unmount();
    setup();
    fireEvent.click(screen.getByRole('checkbox'));
    fireEvent.click(screen.getByRole('button', { name: button }));
    expect(screen.getByRole('alert')).toHaveTextContent(/no second request/i);
    expect(fetcher).toHaveBeenCalledTimes(1);
    await act(async () => finish(Response.json({ message: 'No results.' }, { status: 409 })));
  });

  it.each(['seconds', 'http-date'])('honors %s Retry-After, expires without fetching, and requires renewed consent', async format => {
    vi.useFakeTimers(); vi.setSystemTime(new Date('2026-11-30T12:00:00Z'));
    const retryAfter = format === 'seconds' ? '4' : new Date(Date.now() + 4000).toUTCString();
    const fetcher = vi.fn().mockResolvedValueOnce(Response.json({ code: 'AI_RATE_LIMIT', message: 'private upstream diagnostics' }, {
      status: 429, headers: { 'retry-after': retryAfter },
    })).mockRejectedValueOnce(new Error('private proxy diagnostics'));
    vi.stubGlobal('fetch', fetcher);
    setup();
    const checkbox = screen.getByRole('checkbox');
    const go = screen.getByRole('button', { name: button });
    fireEvent.click(checkbox);
    await act(async () => fireEvent.click(go));
    expect(screen.getByRole('alert')).toHaveTextContent(/Gemini is rate limited/);
    expect(screen.queryByText(/private upstream diagnostics/)).not.toBeInTheDocument();
    expect(screen.getByRole('status')).toHaveTextContent(/4 seconds/);
    expect(checkbox).not.toBeChecked();
    expect(checkbox).toBeDisabled();
    await act(async () => vi.advanceTimersByTimeAsync(4000));
    expect(fetcher).toHaveBeenCalledTimes(1);
    expect(go).toBeDisabled();
    expect(checkbox).not.toBeDisabled();
    fireEvent.click(checkbox);
    expect(fetcher).toHaveBeenCalledTimes(1);
    await act(async () => fireEvent.click(go));
    expect(fetcher).toHaveBeenCalledTimes(2);
    expect(checkbox).not.toBeChecked();
    expect(screen.getByRole('alert')).not.toHaveTextContent(/private proxy diagnostics/);
  });

  it.each([
    [{ code: 'AI_CONFIGURATION' }, /administrator/, false],
    [{ message: 'Gemini is not configured. Your deterministic report is unchanged.' }, /administrator/, false],
    [{ code: 'AI_BLOCKED' }, /declined/, false],
    [{ code: 'AI_UNAVAILABLE' }, /temporarily unavailable/, true],
    [{ code: 'private upstream diagnostics' }, /service is unavailable/, true],
  ] as const)('distinguishes optional-provider failure from scan failure and avoids exposing raw diagnostics', async (body, expected, shouldOfferRetry) => {
    const fetcher = vi.fn().mockResolvedValueOnce(Response.json({ message: 'private upstream diagnostics', ...body }, { status: 503 }));
    vi.stubGlobal('fetch', fetcher);
    setup();
    fireEvent.click(screen.getByRole('checkbox'));
    await act(async () => fireEvent.click(screen.getByRole('button', { name: button })));
    expect(screen.getByRole('alert')).toHaveTextContent(expected);
    expect(screen.queryByText(/private upstream diagnostics/)).not.toBeInTheDocument();
    expect(Boolean(screen.queryByText(/check the consent box again/i))).toBe(shouldOfferRetry);
    expect(screen.getByRole('checkbox')).not.toBeChecked();
    expect(fetcher).toHaveBeenCalledTimes(1);
  });

  it('distinguishes non-JSON gateway timeouts from malformed successful reports', async () => {
    const fetcher = vi.fn().mockResolvedValueOnce(new Response('upstream details', { status: 504 }))
      .mockResolvedValueOnce(Response.json({ unrelated: true }));
    vi.stubGlobal('fetch', fetcher);
    setup();
    const checkbox = screen.getByRole('checkbox'), go = screen.getByRole('button', { name: button });
    fireEvent.click(checkbox);
    await act(async () => fireEvent.click(go));
    expect(screen.getByRole('alert')).toHaveTextContent(/timed out/);
    expect(go).toBeDisabled();
    fireEvent.click(checkbox);
    await act(async () => fireEvent.click(go));
    expect(screen.getByRole('alert')).toHaveTextContent(/unreadable or mismatched/);
    expect(fetcher).toHaveBeenCalledTimes(2);
  });
});

describe.each(panels)('$name result provenance', ({ setup, button, fallbackTitle, body }) => {
  it('labels built-in guidance, keeps examples illustrative, and never attributes a provider question to it', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValueOnce(Response.json({ ...body, source: 'builtin' })));
    setup();
    fireEvent.click(screen.getByRole('checkbox'));
    await act(async () => fireEvent.click(screen.getByRole('button', { name: button })));
    expect(screen.getByRole('heading', { name: fallbackTitle })).toBeVisible();
    expect(screen.getByText(/AI provider is temporarily unavailable/)).toBeVisible();
    expect(screen.getByText(/illustrative/i)).toBeVisible();
    expect(screen.getByText(/logger\.info/)).toBeVisible();
    expect(screen.queryByText(/Gemini|AI-assisted|provider-only question/i)).not.toBeInTheDocument();
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
    expect(fetch).toHaveBeenCalledTimes(1);
  });

  it.each([undefined, 'unrecognized'])('rejects missing or unsupported source (%s) even when the rest looks valid', async source => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValueOnce(Response.json({ ...body, source })));
    setup();
    fireEvent.click(screen.getByRole('checkbox'));
    await act(async () => fireEvent.click(screen.getByRole('button', { name: button })));
    expect(screen.getByRole('alert')).toHaveTextContent(/unreadable or mismatched/);
    expect(screen.queryByText(/logger\.info/)).not.toBeInTheDocument();
    expect(screen.queryByRole('heading', { name: fallbackTitle })).not.toBeInTheDocument();
  });
});
