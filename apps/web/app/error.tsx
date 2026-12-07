'use client';
import { Button } from '@/components/ui/button';
import Link from 'next/link';
export default function GlobalError({ reset }: { error: Error & { digest?: string }; reset: () => void }) {
  return <main className="grid min-h-screen place-items-center bg-slate-50 p-5 dark:bg-slate-950"><div className="max-w-md text-center">
    <div role="alert"><p className="eyebrow">Page unavailable</p><h1 className="mt-2 text-3xl font-semibold">We could not load this page.</h1>
    <p className="mt-3 text-sm text-slate-600 dark:text-slate-300">Try loading it again. If the problem persists, you can return to the home page.</p></div>
    <div className="mt-6 flex flex-wrap items-center justify-center gap-5"><Button type="button" onClick={reset}>Try again</Button>
      <Link href="/" className="text-sm font-semibold text-cyan-800 underline underline-offset-4 dark:text-cyan-300">Back to home</Link></div>
  </div></main>;
}
