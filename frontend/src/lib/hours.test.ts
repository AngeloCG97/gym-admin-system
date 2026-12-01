import { describe, expect, it } from 'vitest';
import { formatTime, formatTimeRange, isoWeekday, toTimeInput, weekdayName } from './hours';

describe('formatTime (Costa Rica, 12 h)', () => {
  it.each([
    ['05:00:00', '5:00 a. m.'],
    ['05:30', '5:30 a. m.'],
    ['00:00:00', '12:00 a. m.'],
    ['11:59:00', '11:59 a. m.'],
    ['12:00:00', '12:00 p. m.'],
    ['12:05', '12:05 p. m.'],
    ['13:00:00', '1:00 p. m.'],
    ['21:45:00', '9:45 p. m.'],
    ['24:00:00', '12:00 a. m.'],
  ])('%s → %s', (time, expected) => {
    expect(formatTime(time)).toBe(expected);
  });

  it('rejects something that is not a time', () => {
    expect(() => formatTime('mañana')).toThrow();
  });

  it('formats a range', () => {
    expect(formatTimeRange('05:00:00', '12:00:00')).toBe('5:00 a. m. – 12:00 p. m.');
  });
});

describe('weekdays', () => {
  it('names ISO weekdays', () => {
    expect(weekdayName(1)).toBe('Lunes');
    expect(weekdayName(7)).toBe('Domingo');
    expect(() => weekdayName(0)).toThrow();
  });

  it('gives the ISO weekday of a date', () => {
    expect(isoWeekday('2026-12-07')).toBe(1);
    expect(isoWeekday('2026-12-06')).toBe(7);
    expect(isoWeekday('2026-12-12')).toBe(6);
  });
});

it('trims seconds for time inputs', () => {
  expect(toTimeInput('05:00:00')).toBe('05:00');
  expect(toTimeInput('14:30')).toBe('14:30');
});
