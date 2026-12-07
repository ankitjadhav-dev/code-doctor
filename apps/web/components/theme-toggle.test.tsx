import { hydrateRoot, type Root } from 'react-dom/client';
import { renderToString } from 'react-dom/server';
import { act, cleanup, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { ThemeProvider } from './theme-provider';
import { ThemeToggle } from './theme-toggle';

function Toggle() { return <ThemeProvider><ThemeToggle /></ThemeProvider>; }

beforeEach(() => {
  localStorage.clear();
  document.documentElement.classList.remove('light', 'dark');
  vi.stubGlobal('matchMedia', () => ({ matches: false, addListener() {}, removeListener() {} }));
});
afterEach(() => { cleanup(); localStorage.clear(); vi.restoreAllMocks(); vi.unstubAllGlobals(); });

it('hydrates unchanged toggle markup when the browser has a saved dark preference', async () => {
  const container = document.body.appendChild(document.createElement('div'));
  // Render first with the default (light system); the server cannot see this user's preference.
  container.innerHTML = renderToString(<Toggle />);
  const originalIcons = Array.from(container.querySelectorAll('button svg'));
  localStorage.setItem('theme', 'dark');
  const onRecoverableError = vi.fn();
  const diagnostics = vi.spyOn(console, 'error');
  let root: Root | undefined;
  try {
    await act(async () => { root = hydrateRoot(container, <Toggle />, { onRecoverableError }); });
    expect(document.documentElement).toHaveClass('dark');
    expect(onRecoverableError).not.toHaveBeenCalled();
    expect(diagnostics.mock.calls.flat().join(' ')).not.toMatch(/hydrat|did not match/i);
    const hydratedIcons = container.querySelectorAll('button svg');
    expect(hydratedIcons).toHaveLength(2);
    originalIcons.forEach((icon, i) => expect(hydratedIcons[i]).toBe(icon));
  } finally {
    await act(async () => root?.unmount());
    container.remove();
  }
});

it('switches both directions and restores the selected theme on a fresh mount', async () => {
  const user = userEvent.setup();
  const view = render(<Toggle />);
  const toggle = () => screen.getByRole('button', { name: /switch light or dark/i });
  expect(document.documentElement).toHaveClass('light');
  await user.click(toggle());
  expect(document.documentElement).toHaveClass('dark');
  expect(localStorage.getItem('theme')).toBe('dark');
  view.unmount();
  document.documentElement.classList.remove('dark');
  render(<Toggle />);
  expect(document.documentElement).toHaveClass('dark');
  await user.click(toggle());
  expect(document.documentElement).toHaveClass('light');
  expect(localStorage.getItem('theme')).toBe('light');
});
