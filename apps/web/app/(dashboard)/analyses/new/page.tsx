import { Card, CardContent, CardHeader } from '@/components/ui/card';
import { ConnectAnalysisForm } from '@/features/github/connect-analysis-form';

export default async function NewAnalysisPage({ searchParams }: { searchParams: Promise<{ github?: string }> }) {
  const { github } = await searchParams;
  return <div className="mx-auto max-w-3xl"><p className="eyebrow">GitHub · read-only access</p>
    <h1 className="mt-2 text-3xl font-semibold tracking-tight">Start a new analysis</h1>
    <p className="mt-2 text-slate-600 dark:text-slate-300">Choose an installation, repository and branch. Each report reviews one specific commit.</p>
    {github === 'connected' && <p role="status" className="mt-4 rounded-lg border p-3 text-sm">Installation verified and linked. Choose a repository below.</p>}
    {github === 'unverified' && <p role="alert" className="mt-4 rounded-lg border p-3 text-sm">Installation could not be verified. Try linking the existing installation below as the GitHub account that owns it.</p>}
    <Card className="mt-6"><CardHeader><h2 className="font-semibold">Repository source</h2></CardHeader><CardContent><ConnectAnalysisForm /></CardContent></Card>
  </div>;
}
