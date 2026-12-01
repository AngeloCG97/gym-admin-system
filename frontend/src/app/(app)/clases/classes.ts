/** Clases (`gym_class` + `class_schedule` + `class_cancellation`): GraphQL documents, types and pure form logic of /clases/. */

import { formatTimeRange, weekdayName } from '@/lib/hours';

export interface ClassSchedule {
  id: string;
  weekday: number;
  starts_at: string;
  ends_at: string;
}

export interface GymClass {
  id: string;
  name: string;
  instructor: string | null;
  description: string | null;
  schedules: ClassSchedule[];
}

export interface ClassesData {
  gym_class: GymClass[];
}

export const CLASSES_QUERY = `query Classes {
  gym_class(order_by: { name: asc }) {
    id name instructor description
    schedules(order_by: [{ weekday: asc }, { starts_at: asc }]) { id weekday starts_at ends_at }
  }
}`;

export const INSERT_CLASS = `mutation InsertClass($object: gym_class_insert_input!) {
  insert_gym_class_one(object: $object) { id }
}`;

/** Edits a Clase and its Horarios de clase in one transaction (see `scheduleChanges`). */
export const SAVE_CLASS = `mutation SaveClass(
  $id: uuid!, $set: gym_class_set_input!, $deleteIds: [uuid!]!,
  $updates: [class_schedule_updates!]!, $inserts: [class_schedule_insert_input!]!
) {
  update_gym_class_by_pk(pk_columns: { id: $id }, _set: $set) { id }
  delete_class_schedule(where: { id: { _in: $deleteIds } }) { affected_rows }
  update_class_schedule_many(updates: $updates) { affected_rows }
  insert_class_schedule(objects: $inserts) { affected_rows }
}`;

export const DELETE_CLASS = `mutation DeleteClass($id: uuid!) {
  delete_gym_class_by_pk(id: $id) { id }
}`;

export const CANCEL_OCCURRENCE = `mutation CancelOccurrence($scheduleId: uuid!, $date: date!, $reason: String) {
  insert_class_cancellation_one(object: { class_schedule_id: $scheduleId, date: $date, reason: $reason }) { id }
}`;

export const UNDO_CANCELLATION = `mutation UndoCancellation($scheduleId: uuid!, $date: date!) {
  delete_class_cancellation(where: { class_schedule_id: { _eq: $scheduleId }, date: { _eq: $date } }) { affected_rows }
}`;

/** A Horario de clase being edited: `HH:MM` from `<input type="time">`; `id` for the ones already saved. */
export interface ScheduleInput {
  id?: string;
  weekday: number;
  startsAt: string;
  endsAt: string;
}

export interface ClassFormFields {
  name: string;
  instructor: string;
  description: string;
  schedules: ScheduleInput[];
}

export interface ClassValues {
  name: string;
  instructor: string | null;
  description: string | null;
}

export interface ClassFormErrors {
  name?: string;
  schedules?: string;
}

const TIME = /^([01][0-9]|2[0-3]):[0-5][0-9](:[0-5][0-9])?$/;

/** Minutes since midnight; `00:00` as an end time means midnight (24:00). */
function minutes(time: string, end = false): number {
  const [h, m] = time.split(':').map(Number);
  const value = h! * 60 + m!;
  return end && value === 0 ? 24 * 60 : value;
}

/** A stored schedule as time-input values (`18:00:00` → `18:00`, `24:00:00` → `00:00`). */
export function toScheduleInput(schedule: ClassSchedule): ScheduleInput {
  const end = schedule.ends_at.slice(0, 5);
  return {
    id: schedule.id,
    weekday: schedule.weekday,
    startsAt: schedule.starts_at.slice(0, 5),
    endsAt: end === '24:00' ? '00:00' : end,
  };
}

/** Error of one Horario de clase, or null when valid. */
export function scheduleError(schedule: ScheduleInput): string | null {
  if (!TIME.test(schedule.startsAt) || !TIME.test(schedule.endsAt)) return 'Indica la hora de inicio y de fin';
  if (minutes(schedule.startsAt) >= minutes(schedule.endsAt, true)) return 'La hora de inicio debe ser antes de la de fin';
  return null;
}

/** Whether two valid schedules of the same weekday overlap (touching is fine: 6:00–7:00 and 7:00–8:00). */
function overlaps(schedules: ScheduleInput[]): boolean {
  return schedules.some((a, i) =>
    schedules.some(
      (b, j) =>
        j > i &&
        a.weekday === b.weekday &&
        minutes(a.startsAt) < minutes(b.endsAt, true) &&
        minutes(b.startsAt) < minutes(a.endsAt, true),
    ),
  );
}

/**
 * Validates the dialog: a name and at least one valid Horario de clase, without overlaps on the same day.
 * Empty optional texts become null.
 */
export function validateClassForm(
  fields: ClassFormFields,
): { values: ClassValues; errors: null } | { values: null; errors: ClassFormErrors } {
  const errors: ClassFormErrors = {};
  const name = fields.name.trim();
  if (!name) errors.name = 'Indica el nombre de la Clase';
  if (fields.schedules.length === 0) errors.schedules = 'Agrega al menos un horario';
  else {
    const error = fields.schedules.map(scheduleError).find((e) => e !== null);
    if (error) errors.schedules = error;
    else if (overlaps(fields.schedules)) errors.schedules = 'Dos horarios del mismo día se traslapan';
  }
  if (errors.name || errors.schedules) return { values: null, errors };
  return {
    values: { name, instructor: fields.instructor.trim() || null, description: fields.description.trim() || null },
    errors: null,
  };
}

interface ScheduleColumns {
  weekday: number;
  starts_at: string;
  ends_at: string;
}

function toColumns(schedule: ScheduleInput): ScheduleColumns {
  return {
    weekday: schedule.weekday,
    starts_at: schedule.startsAt,
    ends_at: minutes(schedule.endsAt) === 0 ? '24:00' : schedule.endsAt,
  };
}

/** Columns for a nested insert (`schedules: { data: [...] }`) of a new Clase. */
export function newScheduleColumns(schedules: ScheduleInput[]): ScheduleColumns[] {
  return schedules.map(toColumns);
}

/**
 * What `SAVE_CLASS` must do to turn the saved schedules into the edited ones: delete the removed ones (their
 * cancelled dates go with them), update the changed ones (moving one to another weekday drops its cancelled
 * dates) and insert the new ones.
 */
export function scheduleChanges(classId: string, saved: ClassSchedule[], edited: ScheduleInput[]) {
  const editedIds = new Set(edited.flatMap((s) => (s.id ? [s.id] : [])));
  const deleteIds = saved.filter((s) => !editedIds.has(s.id)).map((s) => s.id);
  const updates = edited.flatMap((schedule) => {
    const before = saved.find((s) => s.id === schedule.id);
    if (!before) return [];
    const after = toColumns(schedule);
    const unchanged =
      before.weekday === after.weekday &&
      minutes(before.starts_at) === minutes(after.starts_at) &&
      minutes(before.ends_at, true) === minutes(after.ends_at, true);
    return unchanged ? [] : [{ where: { id: { _eq: before.id } }, _set: after }];
  });
  const inserts = edited
    .filter((s) => !s.id || !saved.some((saved) => saved.id === s.id))
    .map((s) => ({ ...toColumns(s), class_id: classId }));
  return { deleteIds, updates, inserts };
}

/**
 * The Horarios de clase as short lines, joining the weekdays with the same hours:
 * `Lunes y miércoles · 6:00 p. m. – 7:00 p. m.`
 */
export function formatSchedules(schedules: Pick<ClassSchedule, 'weekday' | 'starts_at' | 'ends_at'>[]): string[] {
  const byTime = new Map<string, number[]>();
  const sorted = [...schedules].sort((a, b) => a.weekday - b.weekday || a.starts_at.localeCompare(b.starts_at));
  for (const s of sorted) {
    const key = formatTimeRange(s.starts_at, s.ends_at);
    const days = byTime.get(key) ?? [];
    if (!days.includes(s.weekday)) days.push(s.weekday);
    byTime.set(key, days);
  }
  return [...byTime.entries()].map(([time, days]) => `${joinWeekdays(days)} · ${time}`);
}

/** `[1]` → `Lunes`; `[1, 3]` → `Lunes y miércoles`; `[1, 3, 5]` → `Lunes, miércoles y viernes`. */
function joinWeekdays(weekdays: number[]): string {
  const names = weekdays.map((d, i) => (i === 0 ? weekdayName(d) : weekdayName(d).toLowerCase()));
  return names.length === 1 ? names[0]! : `${names.slice(0, -1).join(', ')} y ${names.at(-1)}`;
}
