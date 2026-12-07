'use client';
import { Moon, Sun } from 'lucide-react';
import { useTheme } from 'next-themes';
import { Button } from '@/components/ui/button';
export function ThemeToggle() {
  const { setTheme } = useTheme();
  // The next-themes bootstrap sets the document class before paint. Keep both icons
  // in the HTML so a saved or OS-provided theme never changes the hydration tree.
  return <Button
    type="button" variant="ghost" size="sm" className="size-10 shrink-0 p-0"
    aria-label="Switch light or dark theme" title="Switch light or dark theme"
    onClick={() => setTheme(document.documentElement.classList.contains('dark') ? 'light' : 'dark')}
  >
    <Moon aria-hidden="true" size={17} className="dark:hidden" />
    <Sun aria-hidden="true" size={17} className="hidden dark:block" />
  </Button>;
}
