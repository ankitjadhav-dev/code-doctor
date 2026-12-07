import { cn } from '@/lib/utils';

export function ScoreRing({ score, size = 'large' }: { score: number; size?: 'large' | 'small' }) {
  const value = Number.isFinite(score) ? Math.min(100, Math.max(0, Math.round(score))) : null;
  const color = value === null ? 'text-slate-400' : value >= 85 ? 'text-teal-500' : value >= 70 ? 'text-amber-500' : 'text-rose-500';
  return <div role="img" aria-label={value === null ? 'No measured health score' : 'Overall health: ' + value + ' out of 100'}
    className={cn('relative grid shrink-0 place-items-center', size === 'large' ? 'size-32 text-4xl' : 'size-14 text-lg')}>
    <svg aria-hidden="true" viewBox="0 0 100 100" className="absolute inset-0 size-full -rotate-90" fill="none" strokeWidth="6">
      <circle cx="50" cy="50" r="45" stroke="currentColor" className="text-slate-200 dark:text-slate-700" />
      <circle cx="50" cy="50" r="45" pathLength="100" stroke="currentColor" className={color} strokeDasharray="100" strokeDashoffset={100 - (value ?? 0)} />
    </svg><span aria-hidden="true" className="font-semibold tracking-tight tabular-nums">{value ?? '—'}</span>
  </div>;
}
