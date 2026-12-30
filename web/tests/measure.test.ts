import { describe, expect, it } from 'vitest';
import { clock, isJournal, timingStats, walkCsv, type Sample } from '../src/engine/measure';

const walk: Sample = {
  from: 'Hanson Hall', to: 'Science Center', path: ['hanson-hall', 'science-center'],
  predicted: 360, actual: 420, started: 1767300000000, pace: 80, metres: 480,
};

describe('timed walks', () => {
  it('never reports accuracy without samples', () => {
    expect(timingStats([])).toBeNull();
  });
  it('keeps the sign of bias and includes the exact 60 second boundary', () => {
    expect(timingStats([walk, { ...walk, actual: 270 }])).toEqual({ meanAbsolute: 75, bias: -15, withinMinute: 1 });
  });
  it('compares seconds without rounding trips up to a whole minute', () => {
    expect(clock(61)).toBe('1:01');
    expect(clock(3599.6)).toBe('60:00');
  });
  it('rejects invalid persisted samples and distinguishes ongoing trials', () => {
    const active = { ...walk, actual: undefined };
    expect(isJournal({ active, samples: [walk] })).toBe(true);
    expect(isJournal({ active: null, samples: [active] })).toBe(false);
    expect(isJournal({ active: { ...walk, actual: -1 }, samples: [] })).toBe(false);
    expect(isJournal({ active: null, samples: [{ ...walk, metres: NaN }] })).toBe(false);
  });
  it('escapes CSV text including spreadsheet formulas while keeping signed errors numeric', () => {
    const csv = walkCsv('campus', [{ ...walk, from: ' =2+2', to: 'Hall, "A"', actual: 342 }]);
    expect(csv).toContain('"\' =2+2","Hall, ""A"""');
    expect(csv).toContain('360,342,-18');
  });
});
