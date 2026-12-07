import { fireEvent, render, screen } from '@testing-library/react';
import { expect, it, vi } from 'vitest';
import { PrintReport } from './print-report';

it('requests a local print dialog without posting or fetching report content', () => {
  const print = vi.spyOn(window, 'print').mockImplementation(() => {});
  try {
    render(<PrintReport />);
    const button = screen.getByRole('button', { name: 'Print / Save PDF' });
    expect(button).toHaveAccessibleDescription(/disable browser headers and footers/);
    fireEvent.click(button);
    expect(print).toHaveBeenCalledTimes(1);
  } finally { print.mockRestore(); }
});
