/**
 * "Horario de una fecha" for any screen (Hoy en el Gimnasio, the Cliente's Horarios): the SQL functions
 * `opening_hours_on(day)` / `opening_hours_between(from_day, to_day)` apply the Horario especial over the
 * Horario de atención. Readable by `administrator` and `customer`.
 *
 *   const { data } = useQuery({
 *     queryKey: ['opening-hours-between', from, to],
 *     queryFn: () => gqlRequest<OpeningHoursBetweenData>(OPENING_HOURS_BETWEEN, { from, to }),
 *   });
 *   const days = groupSlotsByDay(data.opening_hours_between);
 */

/** One row of the functions: a range of an open day, or the single row of a closed day (times null). */
export interface OpeningHoursSlot {
  day: string;
  weekday: number;
  opens_at: string | null;
  closes_at: string | null;
  special_day_id: string | null;
  special_day_name: string | null;
  is_closed: boolean;
}

export const OPENING_HOURS_SLOT_FIELDS = 'day weekday opens_at closes_at special_day_id special_day_name is_closed';

export const OPENING_HOURS_ON = `query OpeningHoursOn($day: date!) {
  opening_hours_on(args: { day: $day }, order_by: [{ opens_at: asc }]) { ${OPENING_HOURS_SLOT_FIELDS} }
}`;
export interface OpeningHoursOnData {
  opening_hours_on: OpeningHoursSlot[];
}

export const OPENING_HOURS_BETWEEN = `query OpeningHoursBetween($from: date!, $to: date!) {
  opening_hours_between(args: { from_day: $from, to_day: $to }, order_by: [{ day: asc }, { opens_at: asc }]) {
    ${OPENING_HOURS_SLOT_FIELDS}
  }
}`;
export interface OpeningHoursBetweenData {
  opening_hours_between: OpeningHoursSlot[];
}

/** The hours of one date, ready to show. */
export interface DayHours {
  day: string;
  weekday: number;
  isClosed: boolean;
  /** Name of the Horario especial of that date, if any (the reason to show). */
  specialDayName: string | null;
  ranges: { opensAt: string; closesAt: string }[];
}

/** Groups the function's rows by date (keeps the order of the first row of each date; ranges by opening time). */
export function groupSlotsByDay(slots: OpeningHoursSlot[]): DayHours[] {
  const byDay = new Map<string, DayHours>();
  for (const slot of slots) {
    let day = byDay.get(slot.day);
    if (!day) {
      day = { day: slot.day, weekday: slot.weekday, isClosed: slot.is_closed, specialDayName: slot.special_day_name, ranges: [] };
      byDay.set(slot.day, day);
    }
    if (slot.opens_at && slot.closes_at) day.ranges.push({ opensAt: slot.opens_at, closesAt: slot.closes_at });
  }
  for (const day of byDay.values()) day.ranges.sort((a, b) => a.opensAt.localeCompare(b.opensAt));
  return [...byDay.values()];
}
