'use client';

import { useMemo, useState } from 'react';
import { Button } from '@/components/ui/button';
import { SeverityBadge } from '@/components/reports/severity-badge';
import { guidanceFor } from '@/features/explanations/guidance';
import { FindingRemediation } from '@/features/explanations/finding-remediation';

const ranks = ['CRITICAL', 'HIGH', 'MEDIUM', 'LOW', 'INFO'];
export type ReportFinding = {
  id: string; category: string; severity: string; ruleId: string; title: string; description: string | null;
  evidence: { filePath: string; startLine: number | null; startColumn: number | null; excerpt: string | null }[];
};
type Context = { analysisId?: string; aiConfigured?: boolean };
const location = (e: ReportFinding['evidence'][number]) => e.filePath + (e.startLine !== null ? ':' + e.startLine + (e.startColumn !== null ? ':' + e.startColumn : '') : '');
const categoryName = (value: string) => value.toLowerCase().replaceAll('_', ' ');
const rank = (s: string) => ranks.includes(s) ? ranks.indexOf(s) : ranks.length;
function byLocation(a: ReportFinding, b: ReportFinding) {
  const x = a.evidence[0], y = b.evidence[0];
  return (x?.filePath ?? '').localeCompare(y?.filePath ?? '') || (x?.startLine ?? 0) - (y?.startLine ?? 0) || (x?.startColumn ?? 0) - (y?.startColumn ?? 0) || a.id.localeCompare(b.id);
}
function groupsOf(items: ReportFinding[], sort = 'severity') {
  const map = new Map<string, ReportFinding[]>();
  for (const f of items) {
    const key = [f.ruleId, f.severity, f.category].join('|');
    const existing = map.get(key);
    if (existing) existing.push(f); else map.set(key, [f]);
  }
  const groups = [...map.entries()].map(([key, rows]) => ({ key, rows: rows.sort(byLocation) }));
  return groups.sort((a, b) =>
    (sort === 'count' ? b.rows.length - a.rows.length : sort === 'file' ? byLocation(a.rows[0]!, b.rows[0]!) : 0) ||
    rank(a.rows[0]!.severity) - rank(b.rows[0]!.severity) || a.key.localeCompare(b.key));
}
function CopyAdvice({ text }: { text: string }) {
  const [state, setState] = useState<'idle' | 'copied' | 'manual'>('idle');
  return <div className="flex flex-wrap items-center gap-2">
    <Button variant="outline" size="sm" type="button" onClick={async () => {
      try { await navigator.clipboard.writeText(text); setState('copied'); } catch { setState('manual'); }
    }}>Copy recommendation</Button>
    <span role="status" className="text-xs">{state === 'copied' ? 'Copied.' : state === 'manual' ? 'Clipboard unavailable. Select the recommendation text to copy it manually.' : ''}</span>
  </div>;
}
function Occurrence({ finding, analysisId, aiConfigured }: { finding: ReportFinding } & Context) {
  const [open, setOpen] = useState(false);
  const e = finding.evidence[0];
  return <details className="rounded-lg border p-3 dark:border-slate-700" onToggle={event => setOpen(event.currentTarget.open)}>
    <summary className="cursor-pointer break-all text-sm"><span className="font-mono">{e ? location(e) : 'No location recorded'}</span></summary>
    <div className="mt-3 space-y-3">{finding.evidence.map((e, i) => <div key={i} className="rounded-md bg-slate-100 p-3 text-xs dark:bg-slate-950">
      <p className="break-all font-mono">{location(e)}</p>
      {e.excerpt ? <pre className="mt-2 whitespace-pre-wrap break-all font-semibold"><code>{e.excerpt}</code></pre> : <p className="mt-1">No retained excerpt.</p>}
    </div>)}
      {open && analysisId && <FindingRemediation analysisId={analysisId} findingId={finding.id} configured={Boolean(aiConfigured)} />}
    </div>
  </details>;
}
function PrintFindings({ findings }: { findings: ReportFinding[] }) {
  function evidenceRow(f: ReportFinding) {
    return <li key={f.id} className="print-occurrence">
      {!f.evidence.length && <span>No location recorded.</span>}
      {f.evidence.map((e,i) => <div className="print-location" key={i}><code>{location(e)}</code>{e.excerpt && <pre>{e.excerpt}</pre>}</div>)}
    </li>;
  }
  return <section aria-label="Complete finding list for export" className="report-evidence-print hidden print:block">
    {groupsOf(findings).map(({ key, rows }, index) => {
      const f = rows[0]!, guidance = guidanceFor(f.ruleId);
      return <section key={key} className="print-rule">
        <div className="print-rule-start">
        {index === 0 && <h2 className="print-evidence-heading text-lg font-semibold">Findings &amp; evidence <small>· {findings.length} occurrences</small></h2>}
        <h3 className="font-semibold">{f.severity} · {f.title} ({rows.length})</h3>
        <p className="font-mono text-xs">{f.ruleId} · {categoryName(f.category)}</p><p>{f.description}</p>
        {guidance && <p><strong>Recommendation:</strong> {guidance.change}</p>}
        <ol>{evidenceRow(f)}</ol></div>
        {rows.length > 1 && <ol start={2}>{rows.slice(1).map(evidenceRow)}</ol>}
      </section>;
    })}
  </section>;
}
export function FindingsExplorer({ findings, analysisId, aiConfigured }: { findings: ReportFinding[] } & Context) {
  const [severity, setSeverity] = useState(''), [category, setCategory] = useState('');
  const [search, setSearch] = useState(''), [sort, setSort] = useState('severity');
  const groups = useMemo(() => {
    const term = search.trim().toLowerCase();
    return groupsOf(findings.filter(f => (!category || f.category === category) && (!severity || f.severity === severity) && (!term ||
      [f.title, f.ruleId, ...f.evidence.map(e => e.filePath)].some(s => s.toLowerCase().includes(term)))), sort);
  }, [findings, search, severity, sort, category]);
  if (!findings.length) return <><h2 className="hidden text-lg font-semibold print:block">Findings &amp; evidence</h2><p className="rounded-lg border border-dashed p-5 text-sm">No implemented rules matched the scanned files. This does not guarantee that the repository is issue-free.</p></>;
  const input = 'mt-1 h-10 w-full min-w-0 rounded-lg border bg-transparent px-3 text-sm dark:border-slate-700';
  return <><PrintFindings findings={findings} /><div className="print:hidden"><div className="grid gap-3 text-sm sm:grid-cols-2 xl:grid-cols-[2fr_1fr_1fr_1fr]">
    <label>Search findings<input className={input} type="search" placeholder="Rule, title, or file" value={search} onChange={e => setSearch(e.target.value)} /></label>
    <label>Severity<select className={input} value={severity} onChange={e => setSeverity(e.target.value)}><option value="">All severities</option>{ranks.map(s => <option key={s}>{s}</option>)}</select></label>
    <label>Category<select className={input} value={category} onChange={e => setCategory(e.target.value)}><option value="">All categories</option>{[...new Set(findings.map(f => f.category))].sort().map(c => <option key={c} value={c}>{categoryName(c)}</option>)}</select></label>
    <label>Order by<select className={input} value={sort} onChange={e => setSort(e.target.value)}><option value="severity">Severity first</option><option value="count">Most occurrences</option><option value="file">File and line</option></select></label></div>
    <div className="my-4 flex flex-wrap items-center justify-between gap-2"><p role="status" className="text-sm text-slate-600 dark:text-slate-300">{groups.reduce((n, g) => n + g.rows.length, 0)} of {findings.length} occurrences · {groups.length} rule group{groups.length === 1 ? '' : 's'}</p>
      {(search || category || severity) && <button type="button" className="text-sm font-medium underline" onClick={() => { setSearch(''); setSeverity(''); setCategory(''); }}>Clear filters</button>}</div>
    {!groups.length && <p className="rounded-lg border border-dashed p-4 text-sm">No findings match these filters.</p>}
    <ul className="space-y-2">{groups.map(({ key, rows }) => {
      const f = rows[0]!, guide = guidanceFor(f.ruleId), paths = new Set(rows.flatMap(row => row.evidence.map(e => e.filePath)));
      return <li key={key}><details className="min-w-0 rounded-lg border p-4 dark:border-slate-700">
        <summary className="cursor-pointer break-words"><span className="mr-2 inline-block align-middle"><SeverityBadge severity={f.severity} /></span>
          <strong>{f.title}</strong><span className="mt-2 block text-xs text-slate-600 dark:text-slate-300">{rows.length} occurrence{rows.length === 1 ? '' : 's'} · {paths.size} file{paths.size === 1 ? '' : 's'} · {categoryName(f.category)}</span></summary>
        <div className="mt-4 space-y-3 text-sm"><p className="break-all font-mono text-xs">{f.ruleId}</p><p>{f.description}</p>
          {guide && <div className="space-y-2 rounded-lg bg-slate-50 p-4 dark:bg-slate-950">
            <h4 className="font-semibold">Why it matters</h4><p>{guide.why}</p>
            <h4 className="font-semibold">Suggested change</h4><p>{guide.change}</p><p>{guide.verify}</p>
            <p className="text-xs font-medium text-slate-600 dark:text-slate-300">Illustrative example · not a repository patch</p>
            <pre className="max-w-full overflow-x-auto rounded bg-slate-950 p-3 text-xs leading-relaxed text-slate-100"><code>{guide.example}</code></pre>
            <CopyAdvice text={guide.change + '\n' + guide.verify + '\n\nIllustrative example (not a patch):\n' + guide.example} />
          </div>}
          <h4 className="font-semibold">Locations and evidence</h4>
          {rows.map(row => <Occurrence key={row.id} finding={row} analysisId={analysisId} aiConfigured={aiConfigured} />)}
        </div></details></li>;
    })}</ul></div></>;
}
