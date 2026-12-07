import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { DashboardNav } from './dashboard-nav';

vi.mock('next/navigation', () => ({ usePathname: () => '/dashboard' }));
vi.mock('@/components/theme-toggle', () => ({ ThemeToggle: () => null }));

describe('workspace navigation', () => {
  afterEach(() => { cleanup(); vi.unstubAllGlobals(); });
  it('opens the compact disclosure by keyboard and restores focus on Escape', async () => {
    vi.stubGlobal('matchMedia', () => ({ matches: false }));
    const user = userEvent.setup();
    render(<DashboardNav displayName="Demo User" signOutAction={vi.fn()} />);
    const trigger = screen.getByRole('button', { name: 'Open workspace menu' });
    trigger.focus();
    await user.keyboard('{Enter}');
    await user.tab();
    expect(screen.getByRole('link', { name: 'Overview' })).toHaveFocus();
    await user.keyboard('{Escape}');
    expect(trigger).toHaveFocus();
    expect(trigger).toHaveAttribute('aria-expanded', 'false');
  });
  it('toggles the compact menu, identifies the active page and provides account and sign-out actions', () => {
    render(<DashboardNav displayName="Demo User" signOutAction={vi.fn()} />);
    const toggle = screen.getByRole('button', { name: 'Open workspace menu' });
    expect(toggle).toHaveAttribute('aria-expanded', 'false');
    fireEvent.click(toggle);
    expect(toggle).toHaveAttribute('aria-expanded', 'true');
    expect(screen.getByRole('link', { name: 'Overview' })).toHaveAttribute('aria-current', 'page');
    expect(screen.getByRole('link', { name: 'Demo User' })).toHaveAttribute('href', '/settings');
    expect(screen.getByRole('button', { name: 'Sign out' })).toHaveAttribute('type', 'submit');
    fireEvent.click(screen.getByRole('button', { name: 'Close workspace menu' }));
    expect(toggle).toHaveAttribute('aria-expanded', 'false');
  });
});
