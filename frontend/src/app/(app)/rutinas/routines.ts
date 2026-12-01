/**
 * Rutinas and Plantillas de rutina: GraphQL documents, types and pure helpers (unit tested in routines.test.ts).
 * Both live in `routine` (a Plantilla has no `customer_id`) and share `routine_day` / `routine_exercise`,
 * so the same editor (RoutineEditor) and documents serve both.
 */

export interface Exercise {
  id: string;
  position: number;
  name: string;
  sets: string | null;
  reps: string | null;
  load: string | null;
  rest: string | null;
  notes: string | null;
}

export interface RoutineDay {
  id: string;
  position: number;
  name: string;
  exercises: Exercise[];
}

export interface Routine {
  id: string;
  /** `null` = Plantilla de rutina. */
  customer_id: string | null;
  name: string;
  notes: string | null;
  /** `null` = active (or a Plantilla). */
  archived_at: string | null;
  created_at: string;
  days: RoutineDay[];
}

export type RoutineSummary = Omit<Routine, 'days'>;

export interface RoutineTemplate {
  id: string;
  name: string;
  notes: string | null;
  days_aggregate: { aggregate: { count: number } };
}

const ROUTINE_FIELDS = 'id customer_id name notes archived_at created_at';

export const ROUTINE_QUERY = `
  query Routine($id: uuid!) {
    routine_by_pk(id: $id) {
      ${ROUTINE_FIELDS}
      days(order_by: [{ position: asc }, { created_at: asc }]) {
        id position name
        exercises(order_by: [{ position: asc }, { created_at: asc }]) { id position name sets reps load rest notes }
      }
    }
  }
`;

export const TEMPLATES_QUERY = `
  query RoutineTemplates {
    routine(where: { customer_id: { _is_null: true } }, order_by: [{ name: asc }]) {
      id name notes days_aggregate { aggregate { count } }
    }
  }
`;

/** The Cliente's Rutinas: the active one first, then the historial newest first. */
export const CUSTOMER_ROUTINES_QUERY = `
  query CustomerRoutines($customerId: uuid!) {
    routine(
      where: { customer_id: { _eq: $customerId } }
      order_by: [{ archived_at: desc_nulls_first }, { created_at: desc }]
    ) { ${ROUTINE_FIELDS} }
  }
`;

/** Creates a Plantilla de rutina (the Administrador can only insert routines without Cliente). */
export const INSERT_TEMPLATE = `
  mutation InsertRoutineTemplate($object: routine_insert_input!) {
    insert_routine_one(object: $object) { id }
  }
`;

export const UPDATE_ROUTINE = `
  mutation UpdateRoutine($id: uuid!, $set: routine_set_input!) {
    update_routine_by_pk(pk_columns: { id: $id }, _set: $set) { id }
  }
`;

export const DELETE_ROUTINE = `
  mutation DeleteRoutine($id: uuid!) {
    delete_routine_by_pk(id: $id) { id }
  }
`;

export const ASSIGN_ROUTINE = `
  mutation AssignRoutine($customerId: uuid!, $templateId: uuid, $name: String) {
    assign_routine(args: { customer_id: $customerId, template_id: $templateId, name: $name }) { id }
  }
`;

export const INSERT_DAY = `
  mutation InsertRoutineDay($object: routine_day_insert_input!) {
    insert_routine_day_one(object: $object) { id }
  }
`;

export const UPDATE_DAY = `
  mutation UpdateRoutineDay($id: uuid!, $set: routine_day_set_input!) {
    update_routine_day_by_pk(pk_columns: { id: $id }, _set: $set) { id }
  }
`;

export const DELETE_DAY = `
  mutation DeleteRoutineDay($id: uuid!) {
    delete_routine_day_by_pk(id: $id) { id }
  }
`;

export const REORDER_DAYS = `
  mutation ReorderRoutineDays($updates: [routine_day_updates!]!) {
    update_routine_day_many(updates: $updates) { affected_rows }
  }
`;

export const INSERT_EXERCISE = `
  mutation InsertRoutineExercise($object: routine_exercise_insert_input!) {
    insert_routine_exercise_one(object: $object) { id }
  }
`;

export const UPDATE_EXERCISE = `
  mutation UpdateRoutineExercise($id: uuid!, $set: routine_exercise_set_input!) {
    update_routine_exercise_by_pk(pk_columns: { id: $id }, _set: $set) { id }
  }
`;

export const DELETE_EXERCISE = `
  mutation DeleteRoutineExercise($id: uuid!) {
    delete_routine_exercise_by_pk(id: $id) { id }
  }
`;

export const REORDER_EXERCISES = `
  mutation ReorderRoutineExercises($updates: [routine_exercise_updates!]!) {
    update_routine_exercise_many(updates: $updates) { affected_rows }
  }
`;

/** Trimmed text, or `null` when empty (optional text columns). */
export function textOrNull(text: string): string | null {
  const trimmed = text.trim();
  return trimmed ? trimmed : null;
}

/** Position for a new Día or Ejercicio: after the last one. */
export function nextPosition(items: { position: number }[]): number {
  return items.reduce((max, item) => Math.max(max, item.position), 0) + 1;
}

/**
 * Moves `items[index]` one place up (`-1`) or down (`+1`) and renumbers the list 1..n.
 * Returns the `update_<table>_many` updates for the rows whose position changes (empty when it can't move).
 */
export function moveUpdates(items: { id: string; position: number }[], index: number, direction: -1 | 1) {
  const target = index + direction;
  if (index < 0 || index >= items.length || target < 0 || target >= items.length) return [];
  const reordered = [...items];
  [reordered[index], reordered[target]] = [reordered[target]!, reordered[index]!];
  return reordered.flatMap((item, i) =>
    item.position === i + 1 ? [] : [{ where: { id: { _eq: item.id } }, _set: { position: i + 1 } }],
  );
}

/** "4 × 10-12 · 20 kg · Descanso 90 s" (only the parts that are filled in). */
export function formatExerciseSummary(exercise: Pick<Exercise, 'sets' | 'reps' | 'load' | 'rest'>): string {
  const sets = exercise.sets?.trim();
  const reps = exercise.reps?.trim();
  const load = exercise.load?.trim();
  const rest = exercise.rest?.trim();
  const parts: string[] = [];
  if (sets && reps) parts.push(`${sets} × ${reps}`);
  else if (sets) parts.push(`${sets} ${sets === '1' ? 'serie' : 'series'}`);
  else if (reps) parts.push(`${reps} reps`);
  if (load) parts.push(load);
  if (rest) parts.push(`Descanso ${rest}`);
  return parts.join(' · ');
}

/** "1 Día", "3 Días". */
export function formatDayCount(count: number): string {
  return count === 1 ? '1 Día' : `${count} Días`;
}

/** Costa Rica date (`dd/mm/aaaa`) of a timestamp such as `created_at` / `archived_at`. */
export function formatTimestampDate(timestamp: string): string {
  return new Intl.DateTimeFormat('es-CR', {
    timeZone: 'America/Costa_Rica',
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
  }).format(new Date(timestamp));
}
