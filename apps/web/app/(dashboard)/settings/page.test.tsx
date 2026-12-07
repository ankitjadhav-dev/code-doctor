import { render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import SettingsPage from './page';

vi.mock('@/lib/auth', () => ({ signOut: vi.fn() }));
vi.mock('@/lib/env', () => ({ env: {} }));
vi.mock('@/server/authorization', () => ({ requireWorkspace: async () => ({ user: { name: 'Sam Developer', email: 'sam@example.test' }, organization: { id: 'org', name: 'Sam workspace' }, role: 'OWNER' }) }));
vi.mock('@/components/theme-toggle', () => ({ ThemeToggle: () => <button>Toggle theme</button> }));
vi.mock('@/features/analyses/analysis-run-query.service', () => ({ workspaceConnections: async () => [{ id: 'i', installationId: 42n, accountLogin: 'acme', accountType: 'ORGANIZATION', repositorySelection: 'SELECTED', suspendedAt: null }] }));

describe('workspace settings', () => {
  it('shows real account and connection metadata and links to the correct GitHub settings without secrets', async () => {
    render(await SettingsPage());
    expect(screen.getByText('Sam Developer')).toBeVisible();
    expect(screen.getByText('sam@example.test')).toBeVisible();
    expect(screen.getByText('Sam workspace')).toBeVisible();
    const manage = screen.getByRole('link', { name: /Manage on GitHub/ });
    expect(manage).toHaveAttribute('href', 'https://github.com/organizations/acme/settings/installations/42');
    expect(manage).toHaveAttribute('rel', 'noopener noreferrer');
    expect(screen.getByText('Gemini review: not configured.')).toBeVisible();
    expect(screen.getByRole('button', { name: 'Sign out' })).toHaveAttribute('type', 'submit');
  });
});
