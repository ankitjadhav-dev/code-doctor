import Link from 'next/link';
import { Logo } from '@/components/layout/logo';
import { ThemeToggle } from '@/components/theme-toggle';
import { buttonVariants } from '@/components/ui/button';
export function MarketingNav() {
  return <header className="sticky top-0 z-20 border-b border-slate-200 bg-white/95 dark:border-slate-800 dark:bg-slate-950/95">
    <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-x-3 px-4 pt-2.5 sm:h-16 sm:flex-nowrap sm:px-6 sm:py-0">
      <Logo />
      <nav aria-label="Public navigation" className="order-3 mt-1 flex w-full items-center gap-5 text-sm text-slate-600 sm:order-none sm:mt-0 sm:ml-auto sm:w-auto dark:text-slate-300">
        <Link href="/#how-it-works" className="py-2.5 hover:underline">How it works</Link>
        <Link href="/demo" className="py-2.5 hover:underline">Sample report</Link>
      </nav>
      <div className="flex items-center gap-1.5 sm:ml-3"><ThemeToggle /><Link href="/sign-in" className={buttonVariants({ size: 'sm' })}>Sign in</Link></div>
    </div>
  </header>;
}
