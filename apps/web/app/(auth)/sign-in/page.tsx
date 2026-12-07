import { Github, ShieldCheck } from 'lucide-react';
import Link from 'next/link';
import { redirect } from 'next/navigation';
import { Logo } from '@/components/layout/logo';
import { Button } from '@/components/ui/button';

export const dynamic = 'force-dynamic';
export default async function SignInPage() {
  // Local setup guidance is public; the auth handler itself always requires validated credentials.
  const setupNeeded = process.env.NODE_ENV === 'development' && (!process.env.AUTH_GITHUB_ID || !process.env.AUTH_GITHUB_SECRET);
  if (!setupNeeded) {
    const { auth } = await import('@/lib/auth');
    if ((await auth())?.user) redirect('/dashboard');
  }
  return <main className="grid-pattern grid min-h-screen place-items-center p-5"><section className="w-full max-w-md rounded-2xl border bg-white p-7 shadow-lg dark:border-slate-800 dark:bg-slate-900">
    <Logo href="/" /><p className="eyebrow mt-10">Developer workspace</p><h1 className="mt-2 text-3xl font-semibold tracking-tight">Sign in to Code Doctor</h1>
    <p className="mt-3 text-sm leading-6 text-slate-500">Connect an identity first. Choose the repositories you want to analyze separately.</p>
    {setupNeeded ? <aside className="mt-6 rounded-lg border border-amber-300 p-4 text-sm"><strong>Local GitHub sign-in needs configuration.</strong><p className="mt-2">Add your GitHub OAuth App’s client ID and secret to the web environment and restart the development server. No session has been created.</p></aside> :
      <form className="mt-7" action={async () => { 'use server'; const { signIn } = await import('@/lib/auth'); await signIn('github', { redirectTo: '/dashboard' }); }}><Button className="w-full" size="lg"><Github size={18} />Continue with GitHub</Button></form>}
    <p className="mt-6 flex items-start gap-2 text-xs leading-5 text-slate-500"><ShieldCheck size={16} className="shrink-0 text-emerald-600" />Signing in does not grant access to your repositories.</p>
    <Link href="/demo" className="mt-5 inline-block text-sm font-medium text-cyan-700 underline dark:text-cyan-300">Explore the sample report without an account</Link>
  </section></main>;
}
