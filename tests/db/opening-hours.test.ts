import type pg from 'pg';
import { describe, expect, it } from 'vitest';
import { withRollback } from '../helpers/db.ts';
import { insertOpeningHours, insertSpecialDay } from '../helpers/fixtures.ts';

/**
 * Horario de atención, Horario especial and the "horario de una fecha" functions
 * `opening_hours_on(day)` / `opening_hours_between(from_day, to_day)`.
 * 2030-01-07 is a Monday (ISO weekday 1); 2030-01-06 a Sunday (7).
 */

/** Runs inside a rolled-back transaction with no schedule rows, so dev data never leaks into the assertions. */
function withEmptySchedule<T>(fn: (db: pg.PoolClient) => Promise<T>) {
  return withRollback(async (db) => {
    await db.query('DELETE FROM opening_hours');
    await db.query('DELETE FROM special_day');
    return fn(db);
  });
}

/** Fires the deferred "closed ⇔ no ranges" check now, as COMMIT would, and defers it again. */
async function checkDeferred(db: pg.PoolClient) {
  await db.query('SET CONSTRAINTS ALL IMMEDIATE');
  await db.query('SET CONSTRAINTS ALL DEFERRED');
}

interface Slot {
  day: string;
  weekday: number;
  opens_at: string | null;
  closes_at: string | null;
  special_day_name: string | null;
  is_closed: boolean;
}

const SLOT_COLUMNS = `day::text, weekday, opens_at::text, closes_at::text, special_day_name, is_closed`;

async function hoursOn(db: pg.PoolClient, day: string) {
  const { rows } = await db.query<Slot>(`SELECT ${SLOT_COLUMNS} FROM opening_hours_on($1)`, [day]);
  return rows;
}

async function hoursBetween(db: pg.PoolClient, from: string, to: string) {
  const { rows } = await db.query<Slot>(`SELECT ${SLOT_COLUMNS} FROM opening_hours_between($1, $2)`, [from, to]);
  return rows;
}

describe('opening_hours table', () => {
  it('accepts several ranges per day, touching ranges included', () =>
    withEmptySchedule(async (db) => {
      await insertOpeningHours(db, { weekday: 1, opensAt: '05:00', closesAt: '12:00' });
      await insertOpeningHours(db, { weekday: 1, opensAt: '12:00', closesAt: '14:00' });
      await insertOpeningHours(db, { weekday: 2, opensAt: '11:00', closesAt: '24:00' });
      const { rows } = await db.query('SELECT count(*)::int AS n FROM opening_hours');
      expect(rows[0].n).toBe(3);
    }));

  it('rejects a range whose start is not before its end', () =>
    withEmptySchedule(async (db) => {
      await expect(insertOpeningHours(db, { opensAt: '12:00', closesAt: '12:00' })).rejects.toThrow(
        /opening_hours_range_check/,
      );
    }));

  it('rejects an invalid weekday', () =>
    withEmptySchedule(async (db) => {
      await expect(insertOpeningHours(db, { weekday: 0 })).rejects.toThrow(/check constraint/);
    }));

  it('rejects overlapping ranges on the same day with a Spanish message', () =>
    withEmptySchedule(async (db) => {
      await insertOpeningHours(db, { weekday: 3, opensAt: '05:00', closesAt: '12:00' });
      await expect(insertOpeningHours(db, { weekday: 3, opensAt: '11:00', closesAt: '13:00' })).rejects.toThrow(
        'Los rangos del miércoles se traslapan',
      );
    }));

  it('rejects an update that makes ranges overlap', () =>
    withEmptySchedule(async (db) => {
      await insertOpeningHours(db, { weekday: 1, opensAt: '05:00', closesAt: '12:00' });
      const id = await insertOpeningHours(db, { weekday: 2, opensAt: '06:00', closesAt: '08:00' });
      await expect(db.query('UPDATE opening_hours SET weekday = 1 WHERE id = $1', [id])).rejects.toThrow(/se traslapan/);
    }));

  it('allows the same hours on different days', () =>
    withEmptySchedule(async (db) => {
      await insertOpeningHours(db, { weekday: 1 });
      await insertOpeningHours(db, { weekday: 2 });
    }));
});

describe('special_day table', () => {
  it('allows only one Horario especial per date', () =>
    withEmptySchedule(async (db) => {
      await insertSpecialDay(db, { date: '2030-09-15' });
      await expect(insertSpecialDay(db, { date: '2030-09-15' })).rejects.toThrow(/special_day_date_key/);
    }));

  it('rejects a blank name', () =>
    withEmptySchedule(async (db) => {
      await expect(insertSpecialDay(db, { name: ' ' })).rejects.toThrow(/check constraint/);
    }));

  it('rejects overlapping ranges', () =>
    withEmptySchedule(async (db) => {
      await expect(
        insertSpecialDay(db, { ranges: [['06:00', '10:00'], ['09:00', '11:00']] }),
      ).rejects.toThrow('Los rangos del Horario especial se traslapan');
    }));

  it('rejects an open Horario especial without ranges (at commit)', () =>
    withEmptySchedule(async (db) => {
      await db.query(`INSERT INTO special_day (date, name, is_closed) VALUES ('2030-01-01', 'X', false)`);
      await expect(checkDeferred(db)).rejects.toThrow(
        'El Horario especial necesita al menos un rango o estar cerrado',
      );
    }));

  it('rejects ranges on a closed Horario especial (at commit)', () =>
    withEmptySchedule(async (db) => {
      const id = await insertSpecialDay(db, { ranges: [] });
      await db.query(`INSERT INTO special_day_range (special_day_id, opens_at, closes_at) VALUES ($1, '06:00', '10:00')`, [id]);
      await expect(checkDeferred(db)).rejects.toThrow('Un Horario especial cerrado no tiene rangos');
    }));

  it('rejects deleting the last range of an open Horario especial (at commit)', () =>
    withEmptySchedule(async (db) => {
      const id = await insertSpecialDay(db, { ranges: [['06:00', '10:00']] });
      await checkDeferred(db);
      await db.query('DELETE FROM special_day_range WHERE special_day_id = $1', [id]);
      await expect(checkDeferred(db)).rejects.toThrow(/al menos un rango/);
    }));

  it('accepts replacing the ranges and deleting the day (ranges cascade)', () =>
    withEmptySchedule(async (db) => {
      const id = await insertSpecialDay(db, { ranges: [['06:00', '10:00']] });
      await db.query('DELETE FROM special_day_range WHERE special_day_id = $1', [id]);
      await db.query(`INSERT INTO special_day_range (special_day_id, opens_at, closes_at) VALUES ($1, '07:00', '09:00')`, [id]);
      await checkDeferred(db);
      await db.query(`UPDATE special_day SET is_closed = true WHERE id = $1`, [id]);
      await db.query('DELETE FROM special_day_range WHERE special_day_id = $1', [id]);
      await checkDeferred(db);
      await db.query('DELETE FROM special_day WHERE id = $1', [id]);
      await checkDeferred(db);
    }));
});

describe('opening_hours_on(day)', () => {
  it('returns the ranges of the weekday, in order', () =>
    withEmptySchedule(async (db) => {
      await insertOpeningHours(db, { weekday: 1, opensAt: '14:00', closesAt: '21:00' });
      await insertOpeningHours(db, { weekday: 1, opensAt: '05:00', closesAt: '12:00' });
      await insertOpeningHours(db, { weekday: 2, opensAt: '06:00', closesAt: '20:00' });
      expect(await hoursOn(db, '2030-01-07')).toEqual([
        { day: '2030-01-07', weekday: 1, opens_at: '05:00:00', closes_at: '12:00:00', special_day_name: null, is_closed: false },
        { day: '2030-01-07', weekday: 1, opens_at: '14:00:00', closes_at: '21:00:00', special_day_name: null, is_closed: false },
      ]);
    }));

  it('returns one closed row for a weekday without ranges', () =>
    withEmptySchedule(async (db) => {
      await insertOpeningHours(db, { weekday: 1 });
      expect(await hoursOn(db, '2030-01-06')).toEqual([
        { day: '2030-01-06', weekday: 7, opens_at: null, closes_at: null, special_day_name: null, is_closed: true },
      ]);
    }));

  it('a closed Horario especial replaces the weekday and gives its name', () =>
    withEmptySchedule(async (db) => {
      await insertOpeningHours(db, { weekday: 1 });
      await insertSpecialDay(db, { date: '2030-01-07', name: 'Mantenimiento' });
      expect(await hoursOn(db, '2030-01-07')).toEqual([
        { day: '2030-01-07', weekday: 1, opens_at: null, closes_at: null, special_day_name: 'Mantenimiento', is_closed: true },
      ]);
    }));

  it('an open Horario especial replaces the weekday ranges with its own', () =>
    withEmptySchedule(async (db) => {
      await insertOpeningHours(db, { weekday: 1, opensAt: '05:00', closesAt: '21:00' });
      await insertSpecialDay(db, { date: '2030-01-07', name: 'Feriado', ranges: [['08:00', '12:00']] });
      expect(await hoursOn(db, '2030-01-07')).toEqual([
        { day: '2030-01-07', weekday: 1, opens_at: '08:00:00', closes_at: '12:00:00', special_day_name: 'Feriado', is_closed: false },
      ]);
    }));

  it('an open Horario especial can open a day that is usually closed', () =>
    withEmptySchedule(async (db) => {
      await insertSpecialDay(db, { date: '2030-01-06', name: 'Domingo especial', ranges: [['08:00', '11:00']] });
      const [slot] = await hoursOn(db, '2030-01-06');
      expect(slot).toMatchObject({ opens_at: '08:00:00', is_closed: false, special_day_name: 'Domingo especial' });
    }));
});

describe('opening_hours_between(from_day, to_day)', () => {
  it('returns every date of the range, closed days included', () =>
    withEmptySchedule(async (db) => {
      await insertOpeningHours(db, { weekday: 1, opensAt: '05:00', closesAt: '12:00' });
      await insertOpeningHours(db, { weekday: 1, opensAt: '14:00', closesAt: '21:00' });
      await insertOpeningHours(db, { weekday: 2, opensAt: '05:00', closesAt: '21:00' });
      await insertSpecialDay(db, { date: '2030-01-08', name: 'Feriado' });
      const rows = await hoursBetween(db, '2030-01-06', '2030-01-08');
      expect(rows.map((r) => [r.day, r.opens_at, r.is_closed, r.special_day_name])).toEqual([
        ['2030-01-06', null, true, null],
        ['2030-01-07', '05:00:00', false, null],
        ['2030-01-07', '14:00:00', false, null],
        ['2030-01-08', null, true, 'Feriado'],
      ]);
    }));

  it('returns nothing when to_day is before from_day', () =>
    withEmptySchedule(async (db) => {
      expect(await hoursBetween(db, '2030-01-08', '2030-01-07')).toEqual([]);
    }));

  it('stops after 367 dates', () =>
    withEmptySchedule(async (db) => {
      const rows = await hoursBetween(db, '2030-01-01', '2035-01-01');
      expect(rows).toHaveLength(367);
      expect(rows.at(-1)!.day).toBe('2031-01-02');
    }));
});

describe('gym_settings table', () => {
  it('has exactly one row', () =>
    withRollback(async (db) => {
      const { rows } = await db.query('SELECT id FROM gym_settings');
      expect(rows).toEqual([{ id: true }]);
    }));

  it('rejects a second row', () =>
    withRollback(async (db) => {
      await expect(db.query('INSERT INTO gym_settings DEFAULT VALUES')).rejects.toThrow(/gym_settings_pkey/);
    }));

  it('rejects a WhatsApp that is not 8 digits', () =>
    withRollback(async (db) => {
      await expect(db.query(`UPDATE gym_settings SET whatsapp_phone = '8888-8888'`)).rejects.toThrow(/check constraint/);
    }));

  it('stores an 8-digit WhatsApp and an optional address', () =>
    withRollback(async (db) => {
      const { rows } = await db.query(
        `UPDATE gym_settings SET whatsapp_phone = '88887777', address = NULL RETURNING whatsapp_phone, address`,
      );
      expect(rows).toEqual([{ whatsapp_phone: '88887777', address: null }]);
    }));

  it('rejects a blank address (use NULL)', () =>
    withRollback(async (db) => {
      await expect(db.query(`UPDATE gym_settings SET address = '  '`)).rejects.toThrow(/check constraint/);
    }));
});
