import { describe, expect, it } from 'vitest';
import {
  formatSchedules,
  newScheduleColumns,
  scheduleChanges,
  scheduleError,
  toScheduleInput,
  validateClassForm,
  type ClassSchedule,
} from './classes';

const monday: ClassSchedule = { id: 's1', weekday: 1, starts_at: '18:00:00', ends_at: '19:00:00' };
const wednesday: ClassSchedule = { id: 's2', weekday: 3, starts_at: '18:00:00', ends_at: '19:00:00' };

describe('validateClassForm', () => {
  const schedules = [{ weekday: 1, startsAt: '18:00', endsAt: '19:00' }];

  it('trims the texts and turns empty optional ones into null', () => {
    expect(validateClassForm({ name: ' Yoga ', instructor: '  ', description: ' Relajación ', schedules })).toEqual({
      values: { name: 'Yoga', instructor: null, description: 'Relajación' },
      errors: null,
    });
  });

  it('requires a name and at least one schedule', () => {
    expect(validateClassForm({ name: ' ', instructor: '', description: '', schedules: [] }).errors).toEqual({
      name: 'Indica el nombre de la Clase',
      schedules: 'Agrega al menos un horario',
    });
  });

  it('reports the first invalid schedule', () => {
    const result = validateClassForm({
      name: 'Yoga',
      instructor: '',
      description: '',
      schedules: [...schedules, { weekday: 2, startsAt: '19:00', endsAt: '18:00' }],
    });
    expect(result.errors).toEqual({ schedules: 'La hora de inicio debe ser antes de la de fin' });
  });

  it('rejects overlapping schedules on the same day, but accepts touching ones and other days', () => {
    const form = (extra: { weekday: number; startsAt: string; endsAt: string }) =>
      validateClassForm({ name: 'Yoga', instructor: '', description: '', schedules: [...schedules, extra] }).errors;
    expect(form({ weekday: 1, startsAt: '18:30', endsAt: '19:30' })).toEqual({ schedules: 'Dos horarios del mismo día se traslapan' });
    expect(form({ weekday: 1, startsAt: '18:00', endsAt: '19:00' })).toEqual({ schedules: 'Dos horarios del mismo día se traslapan' });
    expect(form({ weekday: 1, startsAt: '19:00', endsAt: '20:00' })).toBeNull();
    expect(form({ weekday: 2, startsAt: '18:00', endsAt: '19:00' })).toBeNull();
  });
});

describe('scheduleError', () => {
  it('needs both times', () => {
    expect(scheduleError({ weekday: 1, startsAt: '', endsAt: '19:00' })).toBe('Indica la hora de inicio y de fin');
  });
  it('needs the start before the end, 00:00 as end being midnight', () => {
    expect(scheduleError({ weekday: 1, startsAt: '18:00', endsAt: '18:00' })).not.toBeNull();
    expect(scheduleError({ weekday: 1, startsAt: '23:00', endsAt: '00:00' })).toBeNull();
    expect(scheduleError({ weekday: 1, startsAt: '18:00', endsAt: '19:00' })).toBeNull();
  });
});

describe('toScheduleInput / newScheduleColumns', () => {
  it('round-trips a schedule that ends at midnight', () => {
    const input = toScheduleInput({ id: 's', weekday: 5, starts_at: '23:00:00', ends_at: '24:00:00' });
    expect(input).toEqual({ id: 's', weekday: 5, startsAt: '23:00', endsAt: '00:00' });
    expect(newScheduleColumns([input])).toEqual([{ weekday: 5, starts_at: '23:00', ends_at: '24:00' }]);
  });
});

describe('scheduleChanges', () => {
  it('does nothing when nothing changed', () => {
    expect(scheduleChanges('c', [monday, wednesday], [monday, wednesday].map(toScheduleInput))).toEqual({
      deleteIds: [],
      updates: [],
      inserts: [],
    });
  });

  it('deletes removed schedules, updates changed ones and inserts new ones', () => {
    const edited = [
      { ...toScheduleInput(monday), startsAt: '17:30' },
      { weekday: 5, startsAt: '06:00', endsAt: '07:00' },
    ];
    expect(scheduleChanges('c', [monday, wednesday], edited)).toEqual({
      deleteIds: ['s2'],
      updates: [{ where: { id: { _eq: 's1' } }, _set: { weekday: 1, starts_at: '17:30', ends_at: '19:00' } }],
      inserts: [{ class_id: 'c', weekday: 5, starts_at: '06:00', ends_at: '07:00' }],
    });
  });

  it('updates a schedule moved to another weekday', () => {
    const { updates } = scheduleChanges('c', [monday], [{ ...toScheduleInput(monday), weekday: 2 }]);
    expect(updates).toEqual([{ where: { id: { _eq: 's1' } }, _set: { weekday: 2, starts_at: '18:00', ends_at: '19:00' } }]);
  });
});

describe('formatSchedules', () => {
  it('joins the weekdays with the same hours', () => {
    expect(
      formatSchedules([
        wednesday,
        monday,
        { weekday: 5, starts_at: '18:00:00', ends_at: '19:00:00' },
        { weekday: 6, starts_at: '08:00:00', ends_at: '09:30:00' },
      ]),
    ).toEqual(['Lunes, miércoles y viernes · 6:00 p. m. – 7:00 p. m.', 'Sábado · 8:00 a. m. – 9:30 a. m.']);
  });

  it('two weekdays', () => {
    expect(formatSchedules([monday, wednesday])).toEqual(['Lunes y miércoles · 6:00 p. m. – 7:00 p. m.']);
  });

  it('no schedules', () => {
    expect(formatSchedules([])).toEqual([]);
  });
});
