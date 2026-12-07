'use client';
import { Printer } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { useId } from 'react';

export function PrintReport() {
  const hint = useId();
  return <div className="space-y-1 print:hidden"><Button type="button" variant="outline" size="sm" aria-describedby={hint} onClick={() => window.print()}>
    <Printer size={15} aria-hidden="true" /> Print / Save PDF
  </Button><p id={hint} className="max-w-xs text-xs text-slate-600 dark:text-slate-300">For a clean PDF, disable browser headers and footers in print settings.</p></div>;
}
