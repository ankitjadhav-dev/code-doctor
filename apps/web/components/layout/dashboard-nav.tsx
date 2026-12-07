'use client';

import { useRef, useState } from 'react';
import { ArrowUpRight, FileBarChart, LayoutDashboard, LogOut, Menu, Plus, Settings, X } from 'lucide-react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { Logo } from '@/components/layout/logo';
import { ThemeToggle } from '@/components/theme-toggle';

const links = [
  { href: '/dashboard', label: 'Overview', icon: LayoutDashboard },
  { href: '/analyses/new', label: 'New analysis', icon: Plus },
  { href: '/settings', label: 'Settings', icon: Settings },
  { href: '/demo', label: 'Sample report', icon: FileBarChart },
];
export function DashboardNav({ displayName, signOutAction }: { displayName: string; signOutAction: () => Promise<void> }) {
  const pathname = usePathname();
  const [open, setOpen] = useState(false);
  const trigger = useRef<HTMLButtonElement>(null);
  const Icon = open ? X : Menu;
  return <aside className="z-10 shrink-0 border-b bg-white dark:border-slate-800 dark:bg-slate-950 lg:sticky lg:top-0 lg:flex lg:h-screen lg:w-60 lg:flex-col lg:border-b-0 lg:border-r">
    <div className="flex items-center justify-between gap-2 px-4 py-3 lg:px-5 lg:py-6"><Logo href="/dashboard" /><div className="flex items-center"><ThemeToggle />
      <button ref={trigger} type="button" className="grid size-11 place-items-center rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800 lg:hidden" aria-label={open ? 'Close workspace menu' : 'Open workspace menu'} aria-expanded={open} aria-controls="workspace-menu" onKeyDown={event => { if (event.key === 'Escape') setOpen(false); }} onClick={() => setOpen(!open)}><Icon size={19} aria-hidden /></button></div></div>
    <div id="workspace-menu" onKeyDown={event => {
      if (open && event.key === 'Escape' && !window.matchMedia('(min-width: 64rem)').matches) {
        event.preventDefault();
        setOpen(false);
        trigger.current?.focus();
      }
    }} className={(open ? 'flex' : 'hidden') + ' flex-col gap-4 border-t p-4 dark:border-slate-800 lg:flex lg:min-h-0 lg:flex-1 lg:justify-between lg:overflow-auto lg:border-0'}>
      <nav aria-label="Workspace"><p className="px-3 pb-2 text-xs font-semibold uppercase tracking-wider text-slate-600 dark:text-slate-300">Workspace</p>{links.map(({ href, label, icon: NavIcon }) =>
        <Link key={href} href={href} onClick={() => setOpen(false)} aria-current={pathname === href ? 'page' : undefined} className="mt-1 flex min-h-10 items-center gap-3 rounded-lg px-3 text-sm font-medium text-slate-600 hover:bg-slate-100 aria-[current=page]:bg-cyan-50 aria-[current=page]:text-cyan-800 dark:text-slate-300 dark:hover:bg-slate-900 dark:aria-[current=page]:bg-cyan-950 dark:aria-[current=page]:text-cyan-200"><NavIcon size={17} aria-hidden />{label}{href === '/demo' && <ArrowUpRight className="ml-auto" size={14} aria-hidden />}</Link>)}</nav>
      <div className="flex items-center justify-between gap-2 border-t pt-4 dark:border-slate-800"><Link href="/settings" onClick={() => setOpen(false)} className="flex min-w-0 items-center gap-2 rounded"><span aria-hidden className="grid size-9 shrink-0 place-items-center rounded-full bg-slate-100 font-semibold dark:bg-slate-800">{displayName.slice(0, 1).toUpperCase()}</span><span className="truncate text-sm font-medium">{displayName}</span></Link>
        <form action={signOutAction}><button type="submit" title="Sign out" aria-label="Sign out" className="grid size-10 place-items-center rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800"><LogOut size={16} aria-hidden /></button></form>
      </div>
    </div></aside>;
}
