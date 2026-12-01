import type pg from 'pg';
import { describe, expect, it } from 'vitest';
import { withRollback } from '../helpers/db.ts';
import {
  insertClassCancellation,
  insertClassSchedule,
  insertGymClass,
  insertOpeningHours,
  insertSpecialDay,
} from '../helpers/fixtures.ts';

/**
 * Clases (`gym_class`, `class_schedule`, `class_cancellation`) and `class_occurrences(from_day, to_day)`.
 * 2030-01-07 is a Monday (ISO weekday 1), 2030-01-08 a Tuesday, 2030-01-14 the next Monday.
 */

const MONDAY = '2030-01-07';
const TUESDAY = '2030-01-08';
const NEXT_MONDAY = '2030-01-14';

/** Runs inside a rolled-back transaction with no schedule or Clase rows, so dev data never leaks in. */
function withEmptySchedule<T>(fn: (db: pg.PoolClient) => Promise<T>) {
  return withRollback(async (db) => {
    await db.query('DELETE FROM opening_hours');
    await db.query('DELETE FROM special_day');
    await db.query('DELETE FROM gym_class');
    return fn(db);
  });
}

interface Occurrence {
  day: string;
  weekday: number;
  class_id: string;
  class_schedule_id: string;
  name: string;
  instructor: string | null;
  starts_at: string;
  ends_at: string;
  status: 'scheduled' | 'cancelled';
  cancellation: 'automatic' | 'manual' | null;
  reason: string | null;
  outside_opening_hours: boolean;
}

async function occurrences(db: pg.PoolClient, from: string, to: string) {
  const { rows } = await db.query<Occurrence>(
    `SELECT day::text, weekday, class_id, class_schedule_id, name, instructor, starts_at::text, ends_at::text,
            status, cancellation, reason, outside_opening_hours
     FROM class_occurrences($1, $2)`,
    [from, to],
  );
  return rows;
}

/** Status columns of the single occurrence on `day`. */
async function statusOn(db: pg.PoolClient, day: string) {
  const rows = await occurrences(db, day, day);
  expect(rows).toHaveLength(1);
  const { status, cancellation, reason, outside_opening_hours } = rows[0]!;
  return { status, cancellation, reason, outside_opening_hours };
}

/** Monday 5:00–12:00 and 14:00–21:00, plus a "Cardio dance" class Monday 18:00–19:00. */
async function mondayClass(db: pg.PoolClient) {
  await insertOpeningHours(db, { weekday: 1, opensAt: '05:00', closesAt: '12:00' });
  await insertOpeningHours(db, { weekday: 1, opensAt: '14:00', closesAt: '21:00' });
  const classId = await insertGymClass(db, { name: 'Cardio dance', instructor: 'Ana' });
  const scheduleId = await insertClassSchedule(db, { classId, weekday: 1, startsAt: '18:00', endsAt: '19:00' });
  return { classId, scheduleId };
}

const SCHEDULED = { status: 'scheduled', cancellation: null, reason: null, outside_opening_hours: false };

describe('gym_class / class_schedule / class_cancellation tables', () => {
  it('rejects an empty Clase name', () =>
    withEmptySchedule(async (db) => {
      await expect(insertGymClass(db, { name: '  ' })).rejects.toThrow(/gym_class_name_check/);
    }));

  it('rejects a Horario de clase whose start is not before its end', () =>
    withEmptySchedule(async (db) => {
      const classId = await insertGymClass(db);
      await expect(insertClassSchedule(db, { classId, startsAt: '19:00', endsAt: '19:00' })).rejects.toThrow(
        /class_schedule_range_check/,
      );
    }));

  it('rejects an invalid weekday', () =>
    withEmptySchedule(async (db) => {
      const classId = await insertGymClass(db);
      await expect(insertClassSchedule(db, { classId, weekday: 8 })).rejects.toThrow(/check constraint/);
    }));

  it('accepts a Horario de clase that ends at midnight', () =>
    withEmptySchedule(async (db) => {
      const classId = await insertGymClass(db);
      await insertClassSchedule(db, { classId, startsAt: '23:00', endsAt: '24:00' });
    }));

  it('rejects a cancellation on a date that is not the weekday of the schedule', () =>
    withEmptySchedule(async (db) => {
      const { scheduleId } = await mondayClass(db);
      await expect(insertClassCancellation(db, { classScheduleId: scheduleId, date: TUESDAY })).rejects.toThrow(
        'La fecha no cae en lunes (el día de ese horario de la Clase)',
      );
    }));

  it('rejects a second cancellation of the same date and schedule', () =>
    withEmptySchedule(async (db) => {
      const { scheduleId } = await mondayClass(db);
      await insertClassCancellation(db, { classScheduleId: scheduleId, date: MONDAY });
      await expect(insertClassCancellation(db, { classScheduleId: scheduleId, date: MONDAY })).rejects.toThrow(
        /class_cancellation_schedule_date_key/,
      );
    }));

  it('deleting a Clase deletes its schedules and cancellations', () =>
    withEmptySchedule(async (db) => {
      const { classId, scheduleId } = await mondayClass(db);
      await insertClassCancellation(db, { classScheduleId: scheduleId, date: MONDAY });
      await db.query('DELETE FROM gym_class WHERE id = $1', [classId]);
      const { rows } = await db.query(
        `SELECT (SELECT count(*) FROM class_schedule)::int AS schedules, (SELECT count(*) FROM class_cancellation)::int AS cancellations`,
      );
      expect(rows[0]).toEqual({ schedules: 0, cancellations: 0 });
    }));

  it('moving a schedule to another weekday deletes its cancellations; changing the times keeps them', () =>
    withEmptySchedule(async (db) => {
      const { scheduleId } = await mondayClass(db);
      await insertClassCancellation(db, { classScheduleId: scheduleId, date: MONDAY });
      const count = async () =>
        (await db.query<{ n: number }>('SELECT count(*)::int AS n FROM class_cancellation')).rows[0]!.n;

      await db.query(`UPDATE class_schedule SET starts_at = '17:00' WHERE id = $1`, [scheduleId]);
      expect(await count()).toBe(1);
      await db.query(`UPDATE class_schedule SET weekday = 1 WHERE id = $1`, [scheduleId]);
      expect(await count()).toBe(1);
      await db.query(`UPDATE class_schedule SET weekday = 2 WHERE id = $1`, [scheduleId]);
      expect(await count()).toBe(0);
    }));
});

describe('class_occurrences', () => {
  it('returns one row per date and schedule with the Clase data, ordered by day and time', () =>
    withEmptySchedule(async (db) => {
      const { classId, scheduleId } = await mondayClass(db);
      await insertOpeningHours(db, { weekday: 2, opensAt: '05:00', closesAt: '21:00' });
      const yoga = await insertGymClass(db, { name: 'Yoga' });
      const yogaTuesday = await insertClassSchedule(db, { classId: yoga, weekday: 2, startsAt: '07:00', endsAt: '08:00' });
      const yogaMonday = await insertClassSchedule(db, { classId: yoga, weekday: 1, startsAt: '06:00', endsAt: '07:00' });

      const rows = await occurrences(db, MONDAY, NEXT_MONDAY);
      expect(rows.map((r) => [r.day, r.name, r.starts_at])).toEqual([
        [MONDAY, 'Yoga', '06:00:00'],
        [MONDAY, 'Cardio dance', '18:00:00'],
        [TUESDAY, 'Yoga', '07:00:00'],
        [NEXT_MONDAY, 'Yoga', '06:00:00'],
        [NEXT_MONDAY, 'Cardio dance', '18:00:00'],
      ]);
      expect(rows[1]).toEqual({
        day: MONDAY,
        weekday: 1,
        class_id: classId,
        class_schedule_id: scheduleId,
        name: 'Cardio dance',
        instructor: 'Ana',
        starts_at: '18:00:00',
        ends_at: '19:00:00',
        ...SCHEDULED,
      });
      expect(rows.map((r) => r.class_schedule_id)).toEqual([yogaMonday, scheduleId, yogaTuesday, yogaMonday, scheduleId]);
      expect(rows.every((r) => r.status === 'scheduled')).toBe(true);
    }));

  it('returns nothing when no Clase falls in the range', () =>
    withEmptySchedule(async (db) => {
      await mondayClass(db);
      expect(await occurrences(db, TUESDAY, '2030-01-13')).toEqual([]);
    }));

  it('includes both ends and covers at most 93 dates', () =>
    withEmptySchedule(async (db) => {
      await mondayClass(db);
      expect((await occurrences(db, MONDAY, NEXT_MONDAY)).map((r) => r.day)).toEqual([MONDAY, NEXT_MONDAY]);
      const year = await occurrences(db, MONDAY, '2030-12-31');
      expect(year).toHaveLength(14); // 2030-01-07 + 13 weeks = 2030-04-08 (day 91 after from_day)
      expect(year.at(-1)!.day).toBe('2030-04-08');
    }));

  it('a closed Horario especial cancels every Clase of that date automatically, with its name as reason', () =>
    withEmptySchedule(async (db) => {
      await mondayClass(db);
      await insertSpecialDay(db, { date: MONDAY, name: 'Feriado – Año nuevo' });
      expect(await statusOn(db, MONDAY)).toEqual({
        status: 'cancelled',
        cancellation: 'automatic',
        reason: 'Feriado – Año nuevo',
        outside_opening_hours: false,
      });
      expect(await statusOn(db, NEXT_MONDAY)).toEqual(SCHEDULED);
    }));

  it('a Horario especial with reduced hours that leave the Clase out cancels it automatically', () =>
    withEmptySchedule(async (db) => {
      await mondayClass(db);
      await insertSpecialDay(db, { date: MONDAY, name: 'Mantenimiento', ranges: [['08:00', '12:00']] });
      expect(await statusOn(db, MONDAY)).toMatchObject({ status: 'cancelled', cancellation: 'automatic', reason: 'Mantenimiento' });
    }));

  it('a Clase only partly inside the reduced hours is cancelled too (it must fit whole)', () =>
    withEmptySchedule(async (db) => {
      await mondayClass(db);
      await insertSpecialDay(db, { date: MONDAY, name: 'Cierre temprano', ranges: [['08:00', '18:30']] });
      expect(await statusOn(db, MONDAY)).toMatchObject({ status: 'cancelled', cancellation: 'automatic', reason: 'Cierre temprano' });
    }));

  it('a Clase that spans two touching ranges is cancelled (no single range contains it)', () =>
    withEmptySchedule(async (db) => {
      await mondayClass(db);
      await insertSpecialDay(db, { date: MONDAY, name: 'Turnos', ranges: [['08:00', '18:30'], ['18:30', '21:00']] });
      expect(await statusOn(db, MONDAY)).toMatchObject({ status: 'cancelled', cancellation: 'automatic' });
    }));

  it('a Horario especial whose hours contain the Clase leaves it scheduled', () =>
    withEmptySchedule(async (db) => {
      await mondayClass(db);
      await insertSpecialDay(db, { date: MONDAY, name: 'Feriado', ranges: [['08:00', '12:00'], ['17:00', '19:00']] });
      expect(await statusOn(db, MONDAY)).toEqual(SCHEDULED);
    }));

  it('a Horario especial cancels only the Clases that do not fit', () =>
    withEmptySchedule(async (db) => {
      const { classId } = await mondayClass(db);
      await insertClassSchedule(db, { classId, weekday: 1, startsAt: '09:00', endsAt: '10:00' });
      await insertSpecialDay(db, { date: MONDAY, name: 'Medio día', ranges: [['06:00', '12:00']] });
      const rows = await occurrences(db, MONDAY, MONDAY);
      expect(rows.map((r) => [r.starts_at, r.status, r.reason])).toEqual([
        ['09:00:00', 'scheduled', null],
        ['18:00:00', 'cancelled', 'Medio día'],
      ]);
    }));

  it('a Horario especial overrides the weekly hours: the Clase is scheduled on a weekday that is normally closed', () =>
    withEmptySchedule(async (db) => {
      const classId = await insertGymClass(db);
      await insertClassSchedule(db, { classId, weekday: 7, startsAt: '09:00', endsAt: '10:00' });
      await insertSpecialDay(db, { date: '2030-01-06', name: 'Domingo abierto', ranges: [['08:00', '12:00']] });
      expect(await statusOn(db, '2030-01-06')).toEqual(SCHEDULED);
    }));

  it('a Clase outside the weekly Horario de atención is not cancelled: it is flagged as a configuration error', () =>
    withEmptySchedule(async (db) => {
      await insertOpeningHours(db, { weekday: 1, opensAt: '05:00', closesAt: '12:00' });
      const classId = await insertGymClass(db);
      await insertClassSchedule(db, { classId, weekday: 1, startsAt: '18:00', endsAt: '19:00' });
      expect(await statusOn(db, MONDAY)).toEqual({ ...SCHEDULED, outside_opening_hours: true });
    }));

  it('a Clase on a weekday without Horario de atención is flagged, not cancelled', () =>
    withEmptySchedule(async (db) => {
      const classId = await insertGymClass(db);
      await insertClassSchedule(db, { classId, weekday: 1 });
      expect(await statusOn(db, MONDAY)).toEqual({ ...SCHEDULED, outside_opening_hours: true });
    }));

  it('a Clase that ends exactly when the Gimnasio closes fits', () =>
    withEmptySchedule(async (db) => {
      await insertOpeningHours(db, { weekday: 1, opensAt: '18:00', closesAt: '24:00' });
      const classId = await insertGymClass(db);
      await insertClassSchedule(db, { classId, weekday: 1, startsAt: '23:00', endsAt: '24:00' });
      await insertClassSchedule(db, { classId, weekday: 1, startsAt: '18:00', endsAt: '19:00' });
      const rows = await occurrences(db, MONDAY, MONDAY);
      expect(rows.map((r) => r.outside_opening_hours)).toEqual([false, false]);
    }));

  it('a manual cancellation cancels only that date, with its optional reason', () =>
    withEmptySchedule(async (db) => {
      const { scheduleId } = await mondayClass(db);
      await insertClassCancellation(db, { classScheduleId: scheduleId, date: MONDAY, reason: 'Instructora enferma' });
      expect(await statusOn(db, MONDAY)).toEqual({
        status: 'cancelled',
        cancellation: 'manual',
        reason: 'Instructora enferma',
        outside_opening_hours: false,
      });
      expect(await statusOn(db, NEXT_MONDAY)).toEqual(SCHEDULED);
    }));

  it('a manual cancellation without reason has a null reason', () =>
    withEmptySchedule(async (db) => {
      const { scheduleId } = await mondayClass(db);
      await insertClassCancellation(db, { classScheduleId: scheduleId, date: MONDAY });
      expect(await statusOn(db, MONDAY)).toMatchObject({ status: 'cancelled', cancellation: 'manual', reason: null });
    }));

  it('a manual cancellation affects only its own schedule', () =>
    withEmptySchedule(async (db) => {
      const { classId, scheduleId } = await mondayClass(db);
      await insertClassSchedule(db, { classId, weekday: 1, startsAt: '06:00', endsAt: '07:00' });
      await insertClassCancellation(db, { classScheduleId: scheduleId, date: MONDAY });
      const rows = await occurrences(db, MONDAY, MONDAY);
      expect(rows.map((r) => [r.starts_at, r.status])).toEqual([
        ['06:00:00', 'scheduled'],
        ['18:00:00', 'cancelled'],
      ]);
    }));

  it('when both apply, the automatic cancellation wins and the manual one comes back if the Horario especial goes', () =>
    withEmptySchedule(async (db) => {
      const { scheduleId } = await mondayClass(db);
      await insertClassCancellation(db, { classScheduleId: scheduleId, date: MONDAY, reason: 'Instructora enferma' });
      const specialDayId = await insertSpecialDay(db, { date: MONDAY, name: 'Feriado' });
      expect(await statusOn(db, MONDAY)).toEqual({
        status: 'cancelled',
        cancellation: 'automatic',
        reason: 'Feriado',
        outside_opening_hours: false,
      });

      await db.query('DELETE FROM special_day WHERE id = $1', [specialDayId]);
      expect(await statusOn(db, MONDAY)).toMatchObject({ cancellation: 'manual', reason: 'Instructora enferma' });
    }));

  it('a manual cancellation on a Horario especial that contains the Clase stays manual', () =>
    withEmptySchedule(async (db) => {
      const { scheduleId } = await mondayClass(db);
      await insertSpecialDay(db, { date: MONDAY, name: 'Feriado', ranges: [['08:00', '20:00']] });
      await insertClassCancellation(db, { classScheduleId: scheduleId, date: MONDAY, reason: 'Sin instructora' });
      expect(await statusOn(db, MONDAY)).toMatchObject({ status: 'cancelled', cancellation: 'manual', reason: 'Sin instructora' });
    }));
});
