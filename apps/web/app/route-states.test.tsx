import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import Loading from './(dashboard)/loading';
import RouteError from './error';
import NotFound from './not-found';

afterEach(cleanup);
it('announces workspace loading without depending on motion', () => {
  render(<Loading />);
  expect(screen.getByRole('status')).toHaveTextContent('Loading your workspace');
});
it('offers a working retry without exposing diagnostics or claiming monitoring', () => {
  const reset = vi.fn();
  render(<RouteError error={new Error('restricted internal diagnostic')} reset={reset} />);
  expect(screen.getByRole('alert')).toHaveTextContent('could not load this page');
  expect(screen.queryByText(/restricted internal/)).toBeNull();
  fireEvent.click(screen.getByRole('button', { name: 'Try again' }));
  expect(reset).toHaveBeenCalledOnce();
});
it('provides one keyboard target back to the dashboard on a missing route', () => {
  render(<NotFound />);
  expect(screen.getByRole('link', { name: 'Return to dashboard' })).toHaveAttribute('href', '/dashboard');
  expect(screen.queryByRole('button')).toBeNull();
});
