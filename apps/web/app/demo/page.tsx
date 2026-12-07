import Link from 'next/link';
import { MarketingNav } from '@/components/layout/marketing-nav';
import { ReportPreview } from '@/components/reports/report-preview';
export default function DemoPage() {
  return <><div className="print:hidden"><MarketingNav /></div><main className="report-document mx-auto max-w-5xl space-y-6 px-5 py-12"><header><p className="eyebrow">Public demo · built-in sample</p><h1 className="mt-2 text-3xl font-semibold">northstar-web / sample</h1><p className="mt-3 text-slate-500">The real parser and scoring engine evaluated three bundled TypeScript files. This is a fictional project, not a connected repository. No GitHub or AI request is made.</p></header><ReportPreview /><Link href="/sign-in" className="text-sm font-semibold text-cyan-700 dark:text-cyan-300 print:hidden">Sign in to analyze your own repository →</Link></main></>;
}
