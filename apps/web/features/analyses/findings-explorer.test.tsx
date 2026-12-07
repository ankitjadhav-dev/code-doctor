import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { FindingsExplorer, type ReportFinding } from './findings-explorer';

vi.mock('@/features/explanations/finding-remediation', () => ({
  FindingRemediation: ({ findingId, analysisId }: { findingId: string; analysisId: string }) => <p>Review {analysisId}/{findingId}</p>,
}));
const longPath = 'src/' + 'very-long-component-'.repeat(18) + '/index.ts';
const a: ReportFinding = { id: 'a', severity: 'LOW', category: 'CODE_QUALITY', ruleId: 'javascript/no-console', title: 'Console call', description: 'Review logging.', evidence: [{ filePath: longPath, startLine: 2, startColumn: 5, excerpt: 'console' }] };
const b: ReportFinding = { ...a, id: 'b', evidence: [{ filePath: 'src/b.ts', startLine: 12, startColumn: 2, excerpt: 'console' }] };
const c: ReportFinding = { ...a, id: 'c', severity: 'HIGH', category: 'SECURITY', ruleId: 'javascript/no-dynamic-eval', title: 'Dynamic eval', evidence: [{ filePath: 'src/c.ts', startLine: 1, startColumn: 1, excerpt: 'eval' }] };
afterEach(cleanup);

describe('grouped findings', () => {
  it('groups and orders repeated rules; combines category/severity/file filters without changing export', () => {
    render(<FindingsExplorer findings={[a, b, c]} />);
    expect(screen.getByText('3 of 3 occurrences · 2 rule groups')).toBeVisible();
    fireEvent.change(screen.getByLabelText('Severity'), { target: { value: 'LOW' } });
    expect(screen.getByText('2 of 3 occurrences · 1 rule group')).toBeVisible();
    fireEvent.change(screen.getByLabelText('Search findings'), { target: { value: 'src/b.ts' } });
    expect(screen.getByText('1 of 3 occurrences · 1 rule group')).toBeVisible();
    fireEvent.change(screen.getByLabelText('Category'), { target: { value: 'SECURITY' } });
    expect(screen.getByText('No findings match these filters.')).toBeVisible();
    const print = screen.getByLabelText('Complete finding list for export');
    const firstRule = print.querySelector<HTMLElement>('.print-rule-start')!;
    expect(within(firstRule).getByRole('heading', { name: /Findings & evidence/ })).toBeInTheDocument();
    expect(within(firstRule).getByText('src/c.ts:1:1')).toBeInTheDocument();
    expect(within(print).getByText(longPath + ':2:5')).toBeInTheDocument();
    expect(within(print).getAllByRole('listitem', { hidden: true })).toHaveLength(3);
    fireEvent.click(screen.getByRole('button', { name: 'Clear filters' }));
    fireEvent.change(screen.getByLabelText('Order by'), { target: { value: 'count' } });
    const summaries = screen.getAllByText(/occurrences? · \d files? ·/);
    expect(summaries[0]).toHaveTextContent('2 occurrences');
  });

  it('exposes the correct persisted finding only when its occurrence is expanded', async () => {
    render(<FindingsExplorer findings={[a]} analysisId="run" aiConfigured />);
    expect(screen.queryByText('Review run/a')).not.toBeInTheDocument();
    const summary = screen.getByText('1 occurrence · 1 file · code quality');
    fireEvent.click(summary.closest('summary')!);
    const occurrence = screen.getAllByText(longPath + ':2:5').find(el => el.tagName === 'SPAN')!;
    fireEvent.click(occurrence.closest('summary')!);
    await waitFor(() => expect(screen.getByText('Review run/a')).toBeVisible());
  });

  it('copies only the catalog recommendation and provides a manual fallback on clipboard rejection', async () => {
    const writeText = vi.fn().mockResolvedValueOnce(undefined).mockRejectedValueOnce(new Error('denied'));
    const original = Object.getOwnPropertyDescriptor(navigator, 'clipboard');
    Object.defineProperty(navigator, 'clipboard', { configurable: true, value: { writeText } });
    try {
      render(<FindingsExplorer findings={[a]} />);
      fireEvent.click(screen.getByText('1 occurrence · 1 file · code quality').closest('summary')!);
      fireEvent.click(screen.getByRole('button', { name: 'Copy recommendation' }));
      await waitFor(() => expect(screen.getByText('Copied.')).toBeVisible());
      expect(writeText.mock.calls[0]![0]).not.toContain(longPath);
      fireEvent.click(screen.getByRole('button', { name: 'Copy recommendation' }));
      await waitFor(() => expect(screen.getByText(/Clipboard unavailable/)).toBeVisible());
    } finally {
      if (original) Object.defineProperty(navigator, 'clipboard', original); else Reflect.deleteProperty(navigator, 'clipboard');
    }
  });
});
