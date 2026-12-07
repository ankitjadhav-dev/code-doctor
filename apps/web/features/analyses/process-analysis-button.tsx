'use client';

import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { Button } from '@/components/ui/button';

export function ProcessAnalysisButton({ analysisId, label = 'Run deterministic analysis' }: { analysisId: string; label?: string }) {
  const router = useRouter();
  const [pending, setPending] = useState(false);
  const [error, setError] = useState('');
  async function process() {
    setPending(true); setError('');
    try {
      const response = await fetch(`/api/v1/analyses/${encodeURIComponent(analysisId)}/process`, { method: 'POST' });
      if (!response.ok) {
        const body = await response.json();
        setError(typeof body.message === 'string' ? body.message : 'Unable to process analysis.');
      }
    } catch {
      setError('The connection was interrupted. Refresh to check the saved run state.');
    } finally {
      setPending(false);
      router.refresh();
    }
  }
  return <div className="mt-5"><Button disabled={pending} onClick={process}>{pending ? 'Processing request…' : label}</Button>{error && <p role="alert" className="mt-2 text-sm text-rose-600">{error}</p>}</div>;
}
