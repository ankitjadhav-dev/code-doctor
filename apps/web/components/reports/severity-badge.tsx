const colors: Record<string, string> = {
  CRITICAL: 'bg-red-100 text-red-900 dark:bg-red-950 dark:text-red-200',
  HIGH: 'bg-orange-100 text-orange-900 dark:bg-orange-950 dark:text-orange-200',
  MEDIUM: 'bg-amber-100 text-amber-900 dark:bg-amber-950 dark:text-amber-200',
  LOW: 'bg-sky-100 text-sky-900 dark:bg-sky-950 dark:text-sky-200',
  INFO: 'bg-slate-100 text-slate-700 dark:bg-slate-800 dark:text-slate-200',
};

export function SeverityBadge({ severity, count }: { severity: string; count?: number }) {
  return <span className={'inline-flex items-center gap-2 rounded px-2 py-1 text-xs font-medium ' + (colors[severity] ?? colors.INFO)}>
    {severity}{count !== undefined && <strong className="tabular-nums">{count}</strong>}
  </span>;
}
