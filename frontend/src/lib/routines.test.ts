import { describe, expect, it } from 'vitest';
import { formatExerciseSummary, formatTimestampDate } from './routines';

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

describe('formatTimestampDate', () => {
  it("uses Costa Rica's date (UTC-6)", () => {
    expect(formatTimestampDate('2026-03-11T05:00:00+00:00')).toBe('10/03/2026');
    expect(formatTimestampDate('2026-03-11T06:00:00Z')).toBe('11/03/2026');
  });
});
