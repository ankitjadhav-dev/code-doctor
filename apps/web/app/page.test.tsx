import { render, screen, within } from '@testing-library/react';
import { expect, it } from 'vitest';
import { buildSampleReport } from '@/features/reports/fixtures';
import HomePage from './page';

it('offers a public sample and distinguishes its computed scores from live workspace data', () => {
  render(<HomePage />);
  const preview = screen.getByRole('complementary', { name: 'Inside a report' });
  expect(within(preview).getByText('Fictional sample')).toBeVisible();
  expect(preview).toHaveTextContent(`${buildSampleReport().health.overall}/100`);
  expect(within(preview).getByRole('link', { name: 'Open sample report' })).toHaveAttribute('href', '/demo');
  expect(screen.getByRole('link', { name: 'Analyze a repository' })).toHaveAttribute('href', '/sign-in');
  expect(document.getElementById('how-it-works')).toBeVisible();
  expect(screen.getByRole('navigation', { name: 'Footer navigation' })).toBeVisible();
});
