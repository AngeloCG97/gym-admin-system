import { describe, expect, it } from 'vitest';
import { addDays, capitalize, formatDate, formatDateRange, formatLongDate, todayIso } from './dates';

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
  it('writes long dates in Spanish, with the year only when it is not the current one', () => {
    expect(formatLongDate('2026-04-09', '2026-03-10')).toBe('jueves 9 de abril');
    expect(formatLongDate('2026-09-15', '2026-09-01')).toBe('martes 15 de setiembre');
    expect(formatLongDate('2027-01-03', '2026-12-30')).toBe('domingo 3 de enero de 2027');
  });
  it('capitalizes the first letter', () => {
    expect(capitalize('miércoles 1 de julio')).toBe('Miércoles 1 de julio');
    expect(capitalize('')).toBe('');
  });
});
