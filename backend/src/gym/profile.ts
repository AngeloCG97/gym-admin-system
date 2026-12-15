import type { HasuraRequest } from '../hasura.ts';
import { addDays } from '../notifications/messages.ts';

/**
 * Public profile of the Gimnasio (page /perfil/, shared by the Administrador with "Compartir"): contact,
 * Horario de atención (with Horarios especiales), Clases and Modalidades with their prices. Only public data:
 * never Clientes, Pagos or notes. Shapes are Hasura's, so the frontend reuses the Cliente's schedule helpers.
 */
export interface GymProfile {
  contact: { whatsapp: string | null; address: string | null };
  plans: { name: string; days: number; price: number }[];
  /** Weekly Horario de atención (`opening_hours`: ISO weekday, `HH:MM:SS`), without Horarios especiales. */
  weeklyHours: { weekday: number; opens_at: string; closes_at: string }[];
  /** Weekly Clases (`class_schedule` + `gym_class`), without cancellations. */
  weeklyClasses: { name: string; instructor: string | null; weekday: number; starts_at: string; ends_at: string }[];
  /** `opening_hours_between` from `today` to `today + 30` (the week plus upcoming Horarios especiales). */
  openingHours: unknown[];
  /** `class_occurrences` from `today` to `today + 6` (cancelled ones included, with their reason). */
  classes: unknown[];
}

export interface GymProfileStore {
  profile(today: string): Promise<GymProfile>;
}

/** Days of the window: the week of Clases and the 30 days of Horarios especiales (as the Cliente's Horarios). */
export const PROFILE_CLASS_DAYS = 6;
export const PROFILE_HOURS_DAYS = 30;

export function hasuraGymProfileStore(request: HasuraRequest): GymProfileStore {
  return {
    async profile(today) {
      const data = await request<{
        gym_settings: { whatsapp_phone: string | null; address: string | null }[];
        plan: { name: string; days: number; price: number | string }[];
        opening_hours: GymProfile['weeklyHours'];
        class_schedule: { weekday: number; starts_at: string; ends_at: string; gym_class: { name: string; instructor: string | null } }[];
        opening_hours_between: unknown[];
        class_occurrences: unknown[];
      }>(
        `query GymProfile($from: date!, $hoursTo: date!, $classesTo: date!) {
          gym_settings(limit: 1) { whatsapp_phone address }
          plan(order_by: [{ days: asc }, { price: asc }]) { name days price }
          opening_hours(order_by: [{ weekday: asc }, { opens_at: asc }]) { weekday opens_at closes_at }
          class_schedule(order_by: [{ weekday: asc }, { starts_at: asc }]) { weekday starts_at ends_at gym_class { name instructor } }
          opening_hours_between(args: { from_day: $from, to_day: $hoursTo }, order_by: [{ day: asc }, { opens_at: asc }]) {
            day weekday opens_at closes_at special_day_id special_day_name is_closed
          }
          class_occurrences(args: { from_day: $from, to_day: $classesTo }, order_by: [{ day: asc }, { starts_at: asc }, { name: asc }]) {
            day weekday class_id class_schedule_id name instructor starts_at ends_at status cancellation reason
          }
        }`,
        { from: today, hoursTo: addDays(today, PROFILE_HOURS_DAYS), classesTo: addDays(today, PROFILE_CLASS_DAYS) },
      );
      const settings = data.gym_settings[0];
      return {
        contact: {
          whatsapp: settings?.whatsapp_phone?.trim() || null,
          address: settings?.address?.trim() || null,
        },
        plans: data.plan.map((p) => ({ name: p.name, days: p.days, price: Number(p.price) })),
        weeklyHours: data.opening_hours,
        weeklyClasses: data.class_schedule.map(({ gym_class, ...schedule }) => ({
          name: gym_class.name,
          instructor: gym_class.instructor,
          ...schedule,
        })),
        openingHours: data.opening_hours_between,
        classes: data.class_occurrences,
      };
    },
  };
}
