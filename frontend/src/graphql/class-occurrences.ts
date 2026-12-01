/**
 * Clases por fecha for any screen (/clases/ Próximas fechas, the panel's Clases de hoy, the Cliente's Horarios):
 * the SQL function `class_occurrences(from_day, to_day)` (at most 93 dates) gives one row per date and
 * Horario de clase with its state. Readable by `administrator` and `customer`. Never recompute cancellations
 * in the frontend.
 *
 *   const { data } = useQuery({
 *     queryKey: ['class-occurrences', from, to],
 *     queryFn: () => gqlRequest<ClassOccurrencesData>(CLASS_OCCURRENCES, { from, to }),
 *   });
 *   const days = groupOccurrencesByDay(data.class_occurrences);
 *
 * Mutations that change Clases, Horarios de clase, cancellations, Horarios especiales or the Horario de
 * atención invalidate the `['class-occurrences']` prefix.
 */

/**
 * Clase cancelada: `automatic` = that date has a Horario especial (closed, or no range contains the Clase),
 * `reason` is its name; `manual` = cancelled by the Administrador, `reason` optional. When both apply, the
 * automatic one is returned.
 */
export type ClassCancellationKind = 'automatic' | 'manual';

/** One date of one Horario de clase. Times are `HH:MM:SS` (show them with `formatTimeRange`). */
export interface ClassOccurrence {
  day: string;
  weekday: number;
  class_id: string;
  class_schedule_id: string;
  name: string;
  instructor: string | null;
  starts_at: string;
  ends_at: string;
  status: 'scheduled' | 'cancelled';
  cancellation: ClassCancellationKind | null;
  reason: string | null;
  /**
   * Scheduled although it falls outside the weekly Horario de atención (no Horario especial that date): a
   * configuration error to warn the Administrador about, not a cancellation. Clientes' screens ignore it.
   */
  outside_opening_hours: boolean;
}

export const CLASS_OCCURRENCE_FIELDS =
  'day weekday class_id class_schedule_id name instructor starts_at ends_at status cancellation reason outside_opening_hours';

export const CLASS_OCCURRENCES = `query ClassOccurrences($from: date!, $to: date!) {
  class_occurrences(args: { from_day: $from, to_day: $to }, order_by: [{ day: asc }, { starts_at: asc }, { name: asc }]) {
    ${CLASS_OCCURRENCE_FIELDS}
  }
}`;
export interface ClassOccurrencesData {
  class_occurrences: ClassOccurrence[];
}

/** The Clases of one date, ready to show. */
export interface DayClasses {
  day: string;
  weekday: number;
  occurrences: ClassOccurrence[];
}

/** Groups the rows by date (dates ascending, Clases by start time then name). Dates without Clases are absent. */
export function groupOccurrencesByDay(occurrences: ClassOccurrence[]): DayClasses[] {
  const byDay = new Map<string, DayClasses>();
  for (const occurrence of occurrences) {
    let day = byDay.get(occurrence.day);
    if (!day) {
      day = { day: occurrence.day, weekday: occurrence.weekday, occurrences: [] };
      byDay.set(occurrence.day, day);
    }
    day.occurrences.push(occurrence);
  }
  for (const day of byDay.values()) {
    day.occurrences.sort((a, b) => a.starts_at.localeCompare(b.starts_at) || a.name.localeCompare(b.name, 'es'));
  }
  return [...byDay.values()].sort((a, b) => a.day.localeCompare(b.day));
}

/** Text of a Clase cancelada: `Cancelada: Feriado`, or `Cancelada` without a reason. Null when scheduled. */
export function cancellationText(occurrence: Pick<ClassOccurrence, 'status' | 'reason'>): string | null {
  if (occurrence.status !== 'cancelled') return null;
  const reason = occurrence.reason?.trim();
  return reason ? `Cancelada: ${reason}` : 'Cancelada';
}
