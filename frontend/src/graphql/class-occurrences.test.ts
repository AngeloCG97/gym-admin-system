import { describe, expect, it } from 'vitest';
import { cancellationText, groupOccurrencesByDay, type ClassOccurrence } from './class-occurrences';

const occurrence = (overrides: Partial<ClassOccurrence>): ClassOccurrence => ({
  day: '2026-12-07',
  weekday: 1,
  class_id: 'c1',
  class_schedule_id: 's1',
  name: 'Cardio dance',
  instructor: null,
  starts_at: '18:00:00',
  ends_at: '19:00:00',
  status: 'scheduled',
  cancellation: null,
  reason: null,
  outside_opening_hours: false,
  ...overrides,
});

describe('groupOccurrencesByDay', () => {
  it('groups by date, dates ascending and Clases by start time then name', () => {
    const days = groupOccurrencesByDay([
      occurrence({ day: '2026-12-08', weekday: 2, name: 'Yoga', starts_at: '07:00:00' }),
      occurrence({ name: 'Spinning', starts_at: '18:00:00' }),
      occurrence({ name: 'Cardio dance', starts_at: '18:00:00' }),
      occurrence({ name: 'Yoga', starts_at: '06:00:00' }),
    ]);
    expect(days.map((d) => [d.day, d.weekday, d.occurrences.map((o) => o.name)])).toEqual([
      ['2026-12-07', 1, ['Yoga', 'Cardio dance', 'Spinning']],
      ['2026-12-08', 2, ['Yoga']],
    ]);
  });

  it('returns nothing for no rows', () => {
    expect(groupOccurrencesByDay([])).toEqual([]);
  });

  it('keeps cancelled occurrences with their state', () => {
    const cancelled = occurrence({ status: 'cancelled', cancellation: 'automatic', reason: 'Feriado' });
    expect(groupOccurrencesByDay([cancelled])[0]!.occurrences).toEqual([cancelled]);
  });
});

describe('cancellationText', () => {
  it('is null for a scheduled Clase', () => {
    expect(cancellationText(occurrence({}))).toBeNull();
  });

  it('shows the reason of a cancelled Clase', () => {
    expect(cancellationText(occurrence({ status: 'cancelled', reason: 'Feriado – Navidad' }))).toBe('Cancelada: Feriado – Navidad');
  });

  it('shows just "Cancelada" without a reason', () => {
    expect(cancellationText(occurrence({ status: 'cancelled', reason: null }))).toBe('Cancelada');
    expect(cancellationText(occurrence({ status: 'cancelled', reason: '  ' }))).toBe('Cancelada');
  });
});
