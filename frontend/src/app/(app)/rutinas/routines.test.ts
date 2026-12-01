import { describe, expect, it } from 'vitest';
import { formatDayCount, formatExerciseSummary, formatTimestampDate, moveUpdates, nextPosition, textOrNull } from './routines';

describe('textOrNull', () => {
  it('trims and turns empty text into null', () => {
    expect(textOrNull('  20 kg ')).toBe('20 kg');
    expect(textOrNull('   ')).toBeNull();
  });
});

describe('nextPosition', () => {
  it('goes after the highest position (gaps allowed)', () => {
    expect(nextPosition([])).toBe(1);
    expect(nextPosition([{ position: 1 }, { position: 5 }, { position: 2 }])).toBe(6);
  });
});

describe('moveUpdates', () => {
  const items = [
    { id: 'a', position: 1 },
    { id: 'b', position: 2 },
    { id: 'c', position: 3 },
  ];
  const set = (id: string, position: number) => ({ where: { id: { _eq: id } }, _set: { position } });

  it('swaps an item with the previous one', () => {
    expect(moveUpdates(items, 2, -1)).toEqual([set('c', 2), set('b', 3)]);
  });

  it('swaps an item with the next one', () => {
    expect(moveUpdates(items, 0, 1)).toEqual([set('b', 1), set('a', 2)]);
  });

  it('does nothing past the ends', () => {
    expect(moveUpdates(items, 0, -1)).toEqual([]);
    expect(moveUpdates(items, 2, 1)).toEqual([]);
  });

  it('renumbers gaps and repeated positions', () => {
    const messy = [
      { id: 'a', position: 3 },
      { id: 'b', position: 3 },
      { id: 'c', position: 10 },
    ];
    // b already has position 3: no update for it.
    expect(moveUpdates(messy, 1, 1)).toEqual([set('a', 1), set('c', 2)]);
  });
});

describe('formatExerciseSummary', () => {
  it('joins the filled parts', () => {
    expect(formatExerciseSummary({ sets: '4', reps: '10-12', load: '20 kg', rest: '90 s' })).toBe(
      '4 × 10-12 · 20 kg · Descanso 90 s',
    );
    expect(formatExerciseSummary({ sets: '3', reps: 'al fallo', load: null, rest: null })).toBe('3 × al fallo');
  });

  it('handles only series or only repeticiones', () => {
    expect(formatExerciseSummary({ sets: '1', reps: null, load: null, rest: null })).toBe('1 serie');
    expect(formatExerciseSummary({ sets: '3', reps: ' ', load: 'barra sola', rest: null })).toBe('3 series · barra sola');
    expect(formatExerciseSummary({ sets: null, reps: '15', load: null, rest: '1 min' })).toBe('15 reps · Descanso 1 min');
  });

  it('is empty when nothing is filled in', () => {
    expect(formatExerciseSummary({ sets: null, reps: null, load: null, rest: null })).toBe('');
  });
});

describe('formatDayCount', () => {
  it('uses singular for one Día', () => {
    expect(formatDayCount(1)).toBe('1 Día');
    expect(formatDayCount(0)).toBe('0 Días');
  });
});

describe('formatTimestampDate', () => {
  it("uses Costa Rica's date (UTC-6)", () => {
    expect(formatTimestampDate('2026-03-11T05:00:00+00:00')).toBe('10/03/2026');
    expect(formatTimestampDate('2026-03-11T06:00:00Z')).toBe('11/03/2026');
  });
});
