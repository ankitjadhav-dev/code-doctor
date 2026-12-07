import Link from 'next/link';
import { ExternalLink, Github, LogOut, ShieldCheck } from 'lucide-react';
import { requireWorkspace } from '@/server/authorization';
import { signOut } from '@/lib/auth';
import { env } from '@/lib/env';
import { workspaceConnections } from '@/features/analyses/analysis-run-query.service';
import { Card, CardContent, CardHeader } from '@/components/ui/card';
import { Button, buttonVariants } from '@/components/ui/button';
import { ThemeToggle } from '@/components/theme-toggle';

export default async function SettingsPage() {
  const { organization, user, role } = await requireWorkspace();
  const connections = await workspaceConnections(organization.id);
  const name = user.name || user.email || 'Workspace member';
  const initials = name.split(/\s+/).slice(0, 2).map((part) => part.charAt(0)).join('').toUpperCase();
  return <div className="max-w-4xl space-y-6"><header><p className="eyebrow">Workspace settings</p><h1 className="mt-2 text-3xl font-semibold tracking-tight">Account and access</h1><p className="mt-2 text-sm text-slate-600 dark:text-slate-400">Manage your identity, review repository access, and check how analysis data is handled.</p></header>
    <div className="grid gap-4 md:grid-cols-2"><Card><CardHeader><h2 className="font-semibold">Your profile</h2></CardHeader><CardContent>
      <div className="flex items-center gap-3"><span aria-hidden className="grid size-12 shrink-0 place-items-center rounded-full bg-cyan-100 font-semibold text-cyan-900 dark:bg-cyan-950 dark:text-cyan-200">{initials}</span><div className="min-w-0"><p className="break-all font-medium">{name}</p>{user.email && user.email !== name && <p className="break-all text-sm text-slate-600 dark:text-slate-400">{user.email}</p>}<p className="text-xs text-slate-500">Signed in with GitHub OAuth</p></div></div>
      <form className="mt-4" action={async () => { 'use server'; await signOut({ redirectTo: '/' }); }}><Button type="submit" variant="outline" size="sm"><LogOut size={14} aria-hidden />Sign out</Button></form>
    </CardContent></Card><Card><CardHeader><h2 className="font-semibold">Workspace</h2></CardHeader><CardContent>
      <p className="break-words font-medium">{organization.name}</p><p className="mt-1 text-sm text-slate-600 dark:text-slate-400">Workspace role: {role.toLowerCase()}</p><p className="mt-3 text-sm text-slate-600 dark:text-slate-400">Reports and connections are scoped to this workspace. Signing out ends your session; it does not revoke the GitHub App.</p>
    </CardContent></Card></div>
    <Card><CardHeader><p className="eyebrow">Authorization</p><h2 className="mt-1 flex items-center gap-2 font-semibold"><Github size={17} aria-hidden />GitHub App installations</h2></CardHeader><CardContent className="space-y-4 text-sm">
      <p className="text-slate-600 dark:text-slate-400">OAuth identifies you. Repository access comes from a separate read-only GitHub App installation. Change repository selection, suspend, or uninstall it on GitHub.</p>
      {connections.length ? <ul className="divide-y dark:divide-slate-800">{connections.slice(0, 20).map(install => {
        const manage = install.accountType === 'ORGANIZATION' && /^[A-Za-z0-9-]+$/.test(install.accountLogin)
          ? 'https://github.com/organizations/' + encodeURIComponent(install.accountLogin) + '/settings/installations/' + install.installationId.toString()
          : 'https://github.com/settings/installations/' + install.installationId.toString();
        return <li key={install.id} className="flex flex-wrap items-center justify-between gap-3 py-3"><div><p className="break-all font-medium">{install.accountLogin}</p><p className="text-xs text-slate-600 dark:text-slate-400">{install.suspendedAt ? 'Unavailable · reconnect to verify access' : 'Linked'} · {install.repositorySelection === 'ALL' ? 'All repositories' : 'Selected repositories'}</p></div><a className="inline-flex items-center gap-1 font-medium text-cyan-700 dark:text-cyan-300" href={manage} target="_blank" rel="noopener noreferrer">Manage on GitHub <ExternalLink size={14} aria-hidden /></a></li>;
      })}</ul> : <div className="rounded-lg border border-dashed p-4"><p className="font-medium">No installations linked</p><p className="mt-1 text-slate-600 dark:text-slate-400">Connect the GitHub App from New analysis to select a repository and branch.</p></div>}
      {connections.length > 20 && <p className="text-xs text-slate-500">Showing the first 20 saved installations, sorted by account.</p>}
      <Link href="/analyses/new" className={buttonVariants({ variant: 'outline', size: 'sm' })}>{connections.length ? 'Open repository selection' : 'Connect GitHub'}</Link>
    </CardContent></Card>
    <Card><CardHeader><h2 className="flex items-center gap-2 font-semibold"><ShieldCheck size={17} aria-hidden />Analysis privacy</h2></CardHeader><CardContent className="space-y-3 text-sm text-slate-600 dark:text-slate-400">
      <p>Scans read bounded JavaScript and TypeScript files from the selected commit. Code Doctor does not execute repository code, store full files, or apply fixes. Findings retain paths, locations, and short evidence.</p>
      <p><strong>Gemini review: {env.GEMINI_API_KEY ? 'configured' : 'not configured'}.</strong> Reports work without AI. With your consent, a review plan shares rule IDs, severities and counts. A separate finding suggestion shares its rule ID, severity, language and a known syntax marker. Neither prompt includes source lines, paths or repository names.</p>
    </CardContent></Card>
    <Card><CardContent className="flex items-center justify-between gap-3 pt-5"><div><h2 className="font-semibold">Appearance</h2><p className="mt-1 text-sm text-slate-600 dark:text-slate-400">Switch between light and dark themes for this browser.</p></div><ThemeToggle /></CardContent></Card>
  </div>;
}
