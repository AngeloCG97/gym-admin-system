import { describe, expect, it } from 'vitest';
import { addDays, formatDate, formatDateRange, todayIso } from './dates';

describe('dates', () => {
  it('formats ISO dates as dd/mm/yyyy', () => {
    expect(formatDate('2026-01-10')).toBe('10/01/2026');
    expect(formatDate('2026-12-31T00:00:00+00:00')).toBe('31/12/2026');
  });
  it('formats a range', () => {
    expect(formatDateRange('2026-01-10', '2026-01-15')).toBe('10/01/2026 – 15/01/2026');
  });
  it('gives today as a local ISO date', () => {
    expect(todayIso(new Date(2026, 0, 5, 23, 59))).toBe('2026-01-05');
  });
  it('adds days across months and years', () => {
    expect(addDays('2026-12-30', 3)).toBe('2027-01-02');
    expect(addDays('2028-02-28', 1)).toBe('2028-02-29');
    expect(addDays('2026-03-01', -1)).toBe('2026-02-28');
    expect(addDays('2026-01-10', 0)).toBe('2026-01-10');
  });
});
