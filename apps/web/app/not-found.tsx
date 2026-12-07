import Link from 'next/link';
import { buttonVariants } from '@/components/ui/button';
export default function NotFound() {
  return <main className="grid min-h-screen place-items-center bg-slate-50 p-5 text-center dark:bg-slate-950"><div className="max-w-md">
    <p className="eyebrow">404 · Page unavailable</p><h1 className="mt-2 text-3xl font-semibold">We couldn’t find that page.</h1>
    <p className="mt-3 text-sm text-slate-600 dark:text-slate-300">Check the link, or open your dashboard to see the reports available to your workspace.</p>
    <Link href="/dashboard" className={buttonVariants({ className: 'mt-6' })}>Return to dashboard</Link>
  </div></main>;
}
