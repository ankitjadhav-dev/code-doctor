import { redirect } from 'next/navigation';
import { DashboardNav } from '@/components/layout/dashboard-nav';

export default async function DashboardLayout({ children }: { children: React.ReactNode }) {
  if (process.env.NODE_ENV === 'development' && (!process.env.AUTH_GITHUB_ID || !process.env.AUTH_GITHUB_SECRET)) redirect('/sign-in');
  const { auth } = await import('@/lib/auth');
  const session = await auth();
  if (!session?.user) redirect('/sign-in');
  async function signOutAction() { 'use server'; const { signOut } = await import('@/lib/auth'); await signOut({ redirectTo: '/' }); }
  return <div className="min-h-screen bg-slate-50 dark:bg-slate-950 lg:flex"><a href="#workspace" className="sr-only focus:not-sr-only">Skip to workspace</a><DashboardNav displayName={session.user.name || session.user.email || 'Account'} signOutAction={signOutAction} /><main id="workspace" className="min-w-0 flex-1"><div className="mx-auto max-w-7xl p-5 sm:p-8">{children}</div></main></div>;
}
