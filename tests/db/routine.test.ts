import pg from 'pg';
import { afterAll, describe, expect, it } from 'vitest';
import { withRollback } from '../helpers/db.ts';
import { env } from '../helpers/env.ts';
import { insertCustomer, insertRoutine, insertRoutineDay, insertRoutineExercise } from '../helpers/fixtures.ts';

/** Rutinas and Plantillas de rutina (`routine`, `routine_day`, `routine_exercise`), `assign_routine` and the view. */

async function assign(db: pg.ClientBase, customerId: string, templateId: string | null = null, name: string | null = null) {
  const { rows: [routine] } = await db.query<{ id: string; customer_id: string; name: string; notes: string | null; archived_at: Date | null }>(
    'SELECT * FROM assign_routine($1, $2, $3)',
    [customerId, templateId, name],
  );
  return routine!;
}

/** Days and exercises of a routine, in order, without ids. */
async function content(db: pg.PoolClient, routineId: string) {
  const { rows } = await db.query(
    `SELECT d.position AS day_position, d.name AS day,
            e.position, e.name, e.sets, e.reps, e.load, e.rest, e.notes
     FROM routine_day d LEFT JOIN routine_exercise e ON e.routine_day_id = d.id
     WHERE d.routine_id = $1
     ORDER BY d.position, e.position`,
    [routineId],
  );
  return rows;
}

/** Builds a Plantilla with 2 Días (the second one first in insertion order) and 3 Ejercicios. */
async function insertTemplate(db: pg.PoolClient) {
  const templateId = await insertRoutine(db, { name: 'Hipertrofia principiante', notes: 'Ganar masa' });
  const day2 = await insertRoutineDay(db, templateId, { name: 'Día 2 – Espalda', position: 2 });
  const day1 = await insertRoutineDay(db, templateId, { name: 'Día 1 – Pecho', position: 1 });
  await insertRoutineExercise(db, day1, { name: 'Press de banca', position: 1, sets: '4', reps: '10-12', load: '20 kg', rest: '90 s', notes: 'Controlado' });
  await insertRoutineExercise(db, day1, { name: 'Fondos', position: 2, sets: '3', reps: 'al fallo', load: null, rest: null, notes: null });
  await insertRoutineExercise(db, day2, { name: 'Remo', position: 1, sets: '4', reps: '12', load: 'barra sola', rest: '1 min', notes: null });
  return templateId;
}

describe('routine tables', () => {
  it('allows only one active Rutina per Cliente', async () => {
    await withRollback(async (db) => {
      const customerId = await insertCustomer(db);
      await insertRoutine(db, { customerId });
      await expect(insertRoutine(db, { customerId })).rejects.toThrow(/routine_one_active_per_customer/);
    });
  });

  it('allows many archived Rutinas and many Plantillas', async () => {
    await withRollback(async (db) => {
      const customerId = await insertCustomer(db);
      await insertRoutine(db, { customerId, archivedAt: '2026-01-01T00:00:00Z' });
      await insertRoutine(db, { customerId, archivedAt: '2026-02-01T00:00:00Z' });
      await insertRoutine(db, { customerId });
      await insertRoutine(db);
      await expect(insertRoutine(db)).resolves.toBeTruthy();
    });
  });

  it('never archives a Plantilla', async () => {
    await withRollback(async (db) => {
      await expect(insertRoutine(db, { archivedAt: '2026-01-01T00:00:00Z' })).rejects.toThrow(/routine_template_not_archived/);
    });
  });

  it('rejects blank names', async () => {
    await withRollback(async (db) => {
      await expect(insertRoutine(db, { name: '  ' })).rejects.toThrow(/routine_name_check/);
    });
  });

  it("deletes the Cliente's Rutinas with their Días and Ejercicios when the Cliente is deleted", async () => {
    await withRollback(async (db) => {
      const customerId = await insertCustomer(db);
      const routineId = await insertRoutine(db, { customerId });
      const dayId = await insertRoutineDay(db, routineId);
      await insertRoutineExercise(db, dayId);
      await db.query('DELETE FROM customer WHERE id = $1', [customerId]);
      const { rows: [counts] } = await db.query(
        `SELECT (SELECT count(*) FROM routine WHERE id = $1)::int AS routines,
                (SELECT count(*) FROM routine_day WHERE id = $2)::int AS days,
                (SELECT count(*) FROM routine_exercise WHERE routine_day_id = $2)::int AS exercises`,
        [routineId, dayId],
      );
      expect(counts).toEqual({ routines: 0, days: 0, exercises: 0 });
    });
  });
});

describe('assign_routine', () => {
  it('copies the Días and Ejercicios of the Plantilla into a new active Rutina', async () => {
    await withRollback(async (db) => {
      const customerId = await insertCustomer(db);
      const templateId = await insertTemplate(db);

      const routine = await assign(db, customerId, templateId);
      expect(routine).toMatchObject({ customer_id: customerId, name: 'Hipertrofia principiante', notes: 'Ganar masa', archived_at: null });
      expect(routine.id).not.toBe(templateId);
      expect(await content(db, routine.id)).toEqual(await content(db, templateId));
      expect(await content(db, routine.id)).toEqual([
        { day_position: 1, day: 'Día 1 – Pecho', position: 1, name: 'Press de banca', sets: '4', reps: '10-12', load: '20 kg', rest: '90 s', notes: 'Controlado' },
        { day_position: 1, day: 'Día 1 – Pecho', position: 2, name: 'Fondos', sets: '3', reps: 'al fallo', load: null, rest: null, notes: null },
        { day_position: 2, day: 'Día 2 – Espalda', position: 1, name: 'Remo', sets: '4', reps: '12', load: 'barra sola', rest: '1 min', notes: null },
      ]);
    });
  });

  it('keeps the copy independent from the Plantilla', async () => {
    await withRollback(async (db) => {
      const customerId = await insertCustomer(db);
      const templateId = await insertTemplate(db);
      const routine = await assign(db, customerId, templateId);
      const before = await content(db, routine.id);

      await db.query(`UPDATE routine_exercise SET reps = '8' WHERE routine_day_id IN (SELECT id FROM routine_day WHERE routine_id = $1)`, [templateId]);
      await db.query('DELETE FROM routine WHERE id = $1', [templateId]);

      expect(await content(db, routine.id)).toEqual(before);
    });
  });

  it('uses the given name instead of the Plantilla name', async () => {
    await withRollback(async (db) => {
      const customerId = await insertCustomer(db);
      const templateId = await insertTemplate(db);
      expect((await assign(db, customerId, templateId, '  Fuerza Ana  ')).name).toBe('Fuerza Ana');
    });
  });

  it('creates an empty Rutina without a Plantilla (named "Rutina" by default)', async () => {
    await withRollback(async (db) => {
      const customerId = await insertCustomer(db);
      const routine = await assign(db, customerId);
      expect(routine).toMatchObject({ name: 'Rutina', notes: null, archived_at: null });
      expect(await content(db, routine.id)).toEqual([]);
      expect((await assign(db, customerId, null, 'Cardio')).name).toBe('Cardio');
    });
  });

  it('archives the previous active Rutina, keeping its content', async () => {
    await withRollback(async (db) => {
      const customerId = await insertCustomer(db);
      const templateId = await insertTemplate(db);
      const first = await assign(db, customerId, templateId);
      const second = await assign(db, customerId);

      const { rows } = await db.query<{ id: string; active: boolean }>(
        'SELECT id, archived_at IS NULL AS active FROM routine WHERE customer_id = $1 ORDER BY created_at',
        [customerId],
      );
      expect(rows).toEqual([
        { id: first.id, active: false },
        { id: second.id, active: true },
      ]);
      expect(await content(db, first.id)).toHaveLength(3);
    });
  });

  it("does not touch other Clientes' Rutinas", async () => {
    await withRollback(async (db) => {
      const ana = await insertCustomer(db);
      const luis = await insertCustomer(db);
      const luisRoutine = await assign(db, luis);
      await assign(db, ana);
      const { rows: [row] } = await db.query('SELECT archived_at FROM routine WHERE id = $1', [luisRoutine.id]);
      expect(row.archived_at).toBeNull();
    });
  });

  it('rejects an unknown Cliente', async () => {
    await withRollback(async (db) => {
      await expect(assign(db, crypto.randomUUID())).rejects.toThrow('El Cliente no existe');
    });
  });

  it('rejects an unknown Plantilla', async () => {
    await withRollback(async (db) => {
      const customerId = await insertCustomer(db);
      await expect(assign(db, customerId, crypto.randomUUID())).rejects.toThrow('La Plantilla de rutina no existe');
    });
  });

  it("rejects a Cliente's Rutina used as Plantilla", async () => {
    await withRollback(async (db) => {
      const customerId = await insertCustomer(db);
      const routine = await assign(db, customerId);
      await expect(assign(db, customerId, routine.id)).rejects.toThrow('La Plantilla de rutina no existe');
    });
  });
});

describe('customer_visible_routine', () => {
  it('shows the active Rutina and the 2 previous ones, newest first', async () => {
    await withRollback(async (db) => {
      const customerId = await insertCustomer(db);
      const other = await insertCustomer(db);
      await insertRoutine(db); // a Plantilla is never visible
      const ids: string[] = [];
      for (const name of ['R1', 'R2', 'R3', 'R4']) ids.push((await assign(db, customerId, null, name)).id);
      await assign(db, other);

      const { rows } = await db.query(
        'SELECT routine_id, rank FROM customer_visible_routine WHERE customer_id = $1 ORDER BY rank',
        [customerId],
      );
      expect(rows).toEqual([
        { routine_id: ids[3], rank: 1 },
        { routine_id: ids[2], rank: 2 },
        { routine_id: ids[1], rank: 3 },
      ]);
      const { rows: [{ count }] } = await db.query('SELECT count(*)::int FROM customer_visible_routine WHERE customer_id = $1', [other]);
      expect(count).toBe(1);
    });
  });

  it('shows the 3 latest archived Rutinas when none is active', async () => {
    await withRollback(async (db) => {
      const customerId = await insertCustomer(db);
      await insertRoutine(db, { customerId, name: 'Vieja', archivedAt: '2026-01-01T00:00:00Z' });
      await insertRoutine(db, { customerId, name: 'B', archivedAt: '2026-02-01T00:00:00Z' });
      await insertRoutine(db, { customerId, name: 'C', archivedAt: '2026-03-01T00:00:00Z' });
      await insertRoutine(db, { customerId, name: 'D', archivedAt: '2026-04-01T00:00:00Z' });
      const { rows } = await db.query(
        `SELECT r.name FROM customer_visible_routine v JOIN routine r ON r.id = v.routine_id
         WHERE v.customer_id = $1 ORDER BY v.rank`,
        [customerId],
      );
      expect(rows.map((r) => r.name)).toEqual(['D', 'C', 'B']);
    });
  });
});

describe('assign_routine concurrency', () => {
  const pool = new pg.Pool({ connectionString: env.databaseUrl, max: 2 });
  let customerId: string | undefined;

  afterAll(async () => {
    if (customerId) await pool.query('DELETE FROM customer WHERE id = $1', [customerId]);
    await pool.end();
  });

  it('two simultaneous assignments leave exactly one active Rutina', async () => {
    const { rows: [row] } = await pool.query<{ id: string }>(
      `INSERT INTO customer (name, phone, password_hash) VALUES ('Concurrente', '79999999', 'x') RETURNING id`,
    );
    customerId = row!.id;
    await pool.query('SELECT assign_routine($1)', [customerId]);

    const [a, b] = [await pool.connect(), await pool.connect()];
    try {
      await a.query('BEGIN');
      await b.query('BEGIN');
      await assign(a, customerId, null, 'A');
      const second = assign(b, customerId, null, 'B'); // waits for A's lock
      await a.query('COMMIT');
      await second;
      await b.query('COMMIT');
    } finally {
      a.release();
      b.release();
    }

    const { rows } = await pool.query<{ name: string; active: boolean }>(
      'SELECT name, archived_at IS NULL AS active FROM routine WHERE customer_id = $1 ORDER BY created_at',
      [customerId],
    );
    expect(rows).toEqual([
      { name: 'Rutina', active: false },
      { name: 'A', active: false },
      { name: 'B', active: true },
    ]);
  });
});
