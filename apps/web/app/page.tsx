import { ArrowDown, ArrowRight, BookOpen, Check, GitBranch, GitCommitHorizontal, Github, ShieldCheck } from 'lucide-react';
import Link from 'next/link';
import { MarketingNav } from '@/components/layout/marketing-nav';
import { Logo } from '@/components/layout/logo';
import { buttonVariants } from '@/components/ui/button';
import { buildSampleReport } from '@/features/reports/fixtures';

const steps = [
  { icon: Github, title: 'Choose the repository', text: 'Sign in with GitHub, then grant the read-only GitHub App access to the repositories you choose.' },
  { icon: GitCommitHorizontal, title: 'Pin the revision', text: 'Select a branch. Code Doctor resolves its commit on GitHub so your report has a fixed reference point.' },
  { icon: BookOpen, title: 'Review the evidence', text: 'Run the bounded scan. Review scores, coverage limits and findings with file locations before deciding what to change.' },
];

function SampleReportCard() {
  const { health: demoScore } = buildSampleReport();
  const dimensions = [
    ['Security', demoScore.security], ['Code quality', demoScore.codeQuality],
    ['Reliability', demoScore.reliability], ['Maintainability', demoScore.maintainability],
  ] as const;
  return <aside aria-labelledby="sample-heading" className="min-w-0 rounded-2xl border border-slate-300 bg-white shadow-lg shadow-slate-900/5 dark:border-slate-700 dark:bg-slate-900">
    <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 px-5 py-4 dark:border-slate-800">
      <p id="sample-heading" className="text-sm font-semibold">Inside a report</p>
      <span className="rounded border border-cyan-200 bg-cyan-50 px-2 py-0.5 text-xs font-medium text-cyan-800 dark:border-cyan-900 dark:bg-cyan-950 dark:text-cyan-200">Fictional sample</span>
    </div>
    <div className="space-y-5 p-5 sm:p-6">
      <div>
        <p className="flex items-center gap-2 text-sm font-semibold"><Github size={16} aria-hidden="true" />northstar-web</p>
        <p className="mt-1 flex items-center gap-1.5 font-mono text-xs text-slate-500 dark:text-slate-400"><GitBranch size={13} aria-hidden="true" />sample</p>
      </div>
      <div className="flex flex-wrap items-end gap-x-3 gap-y-1 border-y border-slate-200 py-4 dark:border-slate-800">
        <span className="text-5xl font-semibold tracking-tight tabular-nums">{demoScore.overall}<span className="ml-1 text-base font-medium text-slate-500 dark:text-slate-400">/100</span></span>
        <span className="pb-1 text-sm text-slate-600 dark:text-slate-300">Sample health score</span>
      </div>
      <dl className="space-y-3">{dimensions.map(([label, value]) => <div key={label} className="grid grid-cols-[minmax(0,1fr)_minmax(0,.8fr)_2ch] items-center gap-3 text-xs">
        <dt className="font-medium">{label}</dt><dd className="col-span-2 grid grid-cols-subgrid items-center">
          <span aria-hidden="true" className="block h-1.5 overflow-hidden rounded-full bg-slate-100 dark:bg-slate-800"><span className="block h-full rounded-full bg-cyan-600 dark:bg-cyan-400" style={{ width: `${value}%` }} /></span>
          <span className="text-right font-mono tabular-nums">{value}</span>
        </dd>
      </div>)}</dl>
      <Link href="/demo" className="inline-flex items-center gap-1.5 text-sm font-semibold text-cyan-800 hover:underline dark:text-cyan-300">Open sample report <ArrowRight aria-hidden="true" size={15} /></Link>
    </div>
  </aside>;
}

export default function HomePage() {
  return <><MarketingNav /><main>
    <section aria-labelledby="hero-heading" className="grid-pattern border-b border-slate-200 dark:border-slate-800">
      <div className="mx-auto grid max-w-6xl items-center gap-8 px-4 py-12 sm:px-6 sm:py-16 lg:grid-cols-[1.16fr_1fr] lg:gap-16 lg:py-24">
        <div className="min-w-0"><p className="eyebrow">GitHub code health · JS / TS</p>
          <h1 id="hero-heading" className="mt-4 max-w-2xl text-balance text-4xl font-semibold leading-[1.06] tracking-[-.045em] sm:text-6xl">A health check for the code you ship.</h1>
          <p className="mt-5 max-w-lg text-base leading-7 text-slate-600 sm:text-lg dark:text-slate-300">Review a specific GitHub commit for JavaScript and TypeScript issues. See which rule fired, where it fired, and how it affected the score.</p>
          <div className="mt-7 flex flex-col gap-3 sm:flex-row sm:flex-wrap"><Link href="/sign-in" className={buttonVariants({ size: 'lg' })}>Analyze a repository <ArrowRight size={16} aria-hidden="true" /></Link><Link href="/demo" className={buttonVariants({ size: 'lg', variant: 'outline' })}>Explore the sample</Link></div>
          <p className="mt-5 flex items-start gap-2 text-xs leading-5 text-slate-600 dark:text-slate-400"><ShieldCheck aria-hidden="true" size={16} className="mt-0.5 shrink-0 text-cyan-700 dark:text-cyan-400" />Read-only repository access. No project code is executed.</p>
        </div>
        <SampleReportCard />
      </div>
    </section>
    <section aria-labelledby="steps-heading" id="how-it-works" className="mx-auto max-w-6xl scroll-mt-28 px-4 py-12 sm:scroll-mt-20 sm:px-6 sm:py-16">
      <p className="eyebrow flex items-center gap-2"><ArrowDown aria-hidden="true" size={14} />How it works</p>
      <h2 id="steps-heading" className="mt-3 max-w-xl text-balance text-3xl font-semibold tracking-tight sm:text-4xl">From a branch to a review plan.</h2>
      <ol className="mt-7 grid gap-4 md:grid-cols-3">{steps.map(({ icon: Icon, title, text }, i) => <li key={title} className="rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
        <div className="flex items-center justify-between"><Icon aria-hidden="true" size={20} className="text-cyan-700 dark:text-cyan-300" /><span className="font-mono text-xs text-slate-500 dark:text-slate-400">0{i + 1}</span></div>
        <h3 className="mt-4 font-semibold">{title}</h3><p className="mt-1.5 text-sm leading-6 text-slate-600 dark:text-slate-300">{text}</p>
      </li>)}</ol>
      <div className="mt-4 rounded-xl border border-dashed border-slate-300 px-5 py-4 text-sm leading-6 text-slate-600 dark:border-slate-700 dark:text-slate-300">
        <p className="flex items-start gap-2"><Check className="mt-1 shrink-0 text-cyan-700 dark:text-cyan-300" aria-hidden="true" size={16} /><span><strong>AI is optional.</strong> Share rule counts for a review plan, or a recognized syntax marker for a finding-specific suggestion. Gemini never receives full source lines, changes scores or edits your repository.</span></p>
      </div>
    </section>
  </main>
  <footer className="border-t border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-950">
    <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-5 px-4 py-6 sm:px-6"><Logo /><nav aria-label="Footer navigation" className="flex flex-wrap gap-5 text-sm text-slate-600 dark:text-slate-300"><Link href="/demo" className="hover:underline">Sample report</Link><Link href="/sign-in" className="hover:underline">Sign in</Link></nav></div>
  </footer></>;
}
