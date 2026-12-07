'use client';
import { useEffect } from 'react';
import { useRouter } from 'next/navigation';

export function RunningRefresh({ until }: { until: number }) {
  const router = useRouter();
  useEffect(() => {
    if (Date.now() >= until) return;
    const interval = setInterval(() => {
      router.refresh();
      if (Date.now() >= until) clearInterval(interval);
    }, 5000);
    return () => clearInterval(interval);
  }, [router, until]);
  return <button className="mt-3 text-sm underline" onClick={() => router.refresh()}>Refresh saved status</button>;
}
