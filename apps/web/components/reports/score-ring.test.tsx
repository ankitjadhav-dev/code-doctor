import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import { ScoreRing } from './score-ring';

describe('ScoreRing', () => {
  afterEach(cleanup);
  it.each([[0, 100], [55, 45], [84, 16], [100, 0], [120, 0], [-20, 100]])('draws a proportional bounded arc at %s', (score, remainder) => {
    render(<ScoreRing score={score} />);
    const meter = screen.getByRole('img', { name: 'Overall health: ' + (100 - remainder) + ' out of 100' });
    expect(meter.querySelector('circle[pathLength]')).toHaveAttribute('stroke-dashoffset', String(remainder));
  });
  it('never substitutes a passing score for missing data', () => {
    render(<ScoreRing score={NaN} />);
    expect(screen.getByRole('img', { name: 'No measured health score' })).toHaveTextContent('—');
  });
});
