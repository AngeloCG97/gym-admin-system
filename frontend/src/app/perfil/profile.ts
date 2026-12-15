import { cancellationText } from '@/graphql/class-occurrences';
import { groupSlotsByDay } from '@/graphql/opening-hours';
import { capitalize, formatLongDate } from '@/lib/dates';
import type { GymProfile } from '@/lib/gym-profile';
import { WEEKDAYS, formatTimeRange, weekdayName } from '@/lib/hours';

/**
 * Compact views of the Perfil público: weekdays with the same hours (or the same Clase) are merged into one
 * row, so the whole week fits in a few lines.
 */

/** `[1,2,3,4,5]` → "Lunes a viernes"; `[2,4]` → "Martes y jueves"; `[1,3,5]` → "Lunes, miércoles y viernes". */
export function weekdaysText(weekdays: number[]): string {
  const days = [...new Set(weekdays)].sort((a, b) => a - b);
  const parts: string[] = [];
  let start = 0;
  for (let i = 1; i <= days.length; i++) {
    if (i < days.length && days[i] === days[i - 1]! + 1) continue;
    const run = days.slice(start, i);
    if (run.length >= 3) parts.push(`${weekdayName(run[0]!)} a ${weekdayName(run.at(-1)!).toLowerCase()}`);
    else parts.push(...run.map(weekdayName));
    start = i;
  }
  const text = parts.map((p, i) => (i === 0 ? p : p.toLowerCase()));
  return capitalize(text.length > 1 ? `${text.slice(0, -1).join(', ')} y ${text.at(-1)}` : (text[0] ?? ''));
}

export interface HoursRow {
  days: string;
  hours: string;
}

/** Weekly Horario de atención grouped by identical hours, in week order: "Lunes a viernes · 5:30 a. m. – …". */
export function weeklyHoursRows(weeklyHours: GymProfile['weeklyHours']): HoursRow[] {
  const byText = new Map<string, number[]>();
  for (const weekday of WEEKDAYS) {
    const ranges = weeklyHours
      .filter((h) => h.weekday === weekday)
      .sort((a, b) => a.opens_at.localeCompare(b.opens_at))
      .map((h) => formatTimeRange(h.opens_at, h.closes_at));
    const text = ranges.length === 0 ? 'Cerrado' : ranges.join(' · ');
    byText.set(text, [...(byText.get(text) ?? []), weekday]);
  }
  return [...byText].map(([hours, days]) => ({ days: weekdaysText(days), hours }));
}

export interface ClassRow {
  name: string;
  instructor: string | null;
  days: string;
  time: string;
}

/** Weekly Clases: one row per Clase and time, with its weekdays ("Cardio Dance · Lunes y jueves · 7:00 p. m. – …"). */
export function weeklyClassRows(weeklyClasses: GymProfile['weeklyClasses']): ClassRow[] {
  const groups = new Map<string, ClassRow & { weekdays: number[]; firstWeekday: number; startsAt: string }>();
  for (const c of weeklyClasses) {
    const key = [c.name, c.instructor ?? '', c.starts_at, c.ends_at].join('|');
    const group = groups.get(key);
    if (group) {
      group.weekdays.push(c.weekday);
      group.firstWeekday = Math.min(group.firstWeekday, c.weekday);
    } else {
      groups.set(key, {
        name: c.name,
        instructor: c.instructor,
        days: '',
        time: formatTimeRange(c.starts_at, c.ends_at),
        weekdays: [c.weekday],
        firstWeekday: c.weekday,
        startsAt: c.starts_at,
      });
    }
  }
  return [...groups.values()]
    .sort((a, b) => a.firstWeekday - b.firstWeekday || a.startsAt.localeCompare(b.startsAt) || a.name.localeCompare(b.name))
    .map(({ name, instructor, time, weekdays }) => ({ name, instructor, time, days: weekdaysText(weekdays) }));
}

/**
 * Upcoming exceptions to the weekly schedule: Horarios especiales (30 days) and Clases canceladas (7 days), by date.
 * "Jueves 25 de diciembre · Navidad: Cerrado", "Jueves 25 de diciembre · Cardio Dance: Cancelada: Feriado".
 */
export function upcomingNotices(profile: Pick<GymProfile, 'openingHours' | 'classes'>, today: string): string[] {
  const notices: { day: string; text: string }[] = [];
  for (const day of groupSlotsByDay(profile.openingHours)) {
    if (!day.specialDayName) continue;
    const hours =
      day.isClosed || day.ranges.length === 0
        ? 'Cerrado'
        : day.ranges.map((r) => formatTimeRange(r.opensAt, r.closesAt)).join(' · ');
    notices.push({ day: day.day, text: `${day.specialDayName}: ${hours}` });
  }
  for (const c of profile.classes) {
    const cancelled = cancellationText(c);
    if (cancelled) notices.push({ day: c.day, text: `${c.name}: ${cancelled}` });
  }
  return notices
    .sort((a, b) => a.day.localeCompare(b.day))
    .map((n) => `${capitalize(formatLongDate(n.day, today))} · ${n.text}`);
}
