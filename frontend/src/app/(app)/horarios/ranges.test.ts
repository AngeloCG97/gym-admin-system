import { describe, expect, it } from 'vitest';
import { normalizeRanges, rangeError, rangesError, toRangeInput } from './ranges';

describe('rangeError', () => {
  it('accepts a valid range', () => {
    expect(rangeError({ opensAt: '05:00', closesAt: '12:00' })).toBeNull();
  });
  it('needs both times', () => {
    expect(rangeError({ opensAt: '', closesAt: '12:00' })).toBe('Indica la hora de apertura y de cierre');
  });
  it('needs the opening before the closing', () => {
    expect(rangeError({ opensAt: '12:00', closesAt: '12:00' })).toBe('La apertura debe ser antes del cierre');
    expect(rangeError({ opensAt: '13:00', closesAt: '12:00' })).toBe('La apertura debe ser antes del cierre');
  });
  it('treats a 00:00 closing as midnight', () => {
    expect(rangeError({ opensAt: '18:00', closesAt: '00:00' })).toBeNull();
    expect(rangeError({ opensAt: '00:00', closesAt: '00:00' })).toBeNull();
  });
});

describe('rangesError', () => {
  it('accepts several ranges, touching included, in any order', () => {
    expect(
      rangesError([
        { opensAt: '14:00', closesAt: '21:00' },
        { opensAt: '05:00', closesAt: '12:00' },
        { opensAt: '12:00', closesAt: '14:00' },
      ]),
    ).toBeNull();
  });
  it('rejects overlapping ranges', () => {
    expect(
      rangesError([
        { opensAt: '05:00', closesAt: '12:00' },
        { opensAt: '11:00', closesAt: '13:00' },
      ]),
    ).toBe('Los rangos se traslapan');
    expect(
      rangesError([
        { opensAt: '20:00', closesAt: '00:00' },
        { opensAt: '22:00', closesAt: '23:00' },
      ]),
    ).toBe('Los rangos se traslapan');
  });
  it('reports a single invalid range first', () => {
    expect(rangesError([{ opensAt: '10:00', closesAt: '09:00' }])).toBe('La apertura debe ser antes del cierre');
  });
  it('accepts no ranges (closed day)', () => {
    expect(rangesError([])).toBeNull();
  });
});

it('normalizes ranges for the mutation', () => {
  expect(
    normalizeRanges([
      { opensAt: '18:00', closesAt: '00:00' },
      { opensAt: '05:00', closesAt: '12:00' },
    ]),
  ).toEqual([
    { opens_at: '05:00', closes_at: '12:00' },
    { opens_at: '18:00', closes_at: '24:00' },
  ]);
});

it('loads stored ranges into time inputs', () => {
  expect(toRangeInput('05:00:00', '12:30:00')).toEqual({ opensAt: '05:00', closesAt: '12:30' });
  expect(toRangeInput('18:00:00', '24:00:00')).toEqual({ opensAt: '18:00', closesAt: '00:00' });
});
