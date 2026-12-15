import type { ClassOccurrence } from '@/graphql/class-occurrences';
import type { OpeningHoursSlot } from '@/graphql/opening-hours';
import { config } from './config';
import { fetchWhileWaking } from './wake';

/** Public profile of the Gimnasio from Hapi's `GET /public/gym-profile` (no session). */
export interface GymProfile {
  contact: { whatsapp: string | null; address: string | null };
  /** Modalidades with their current price. */
  plans: { name: string; days: number; price: number }[];
  /** Weekly Horario de atención (ISO weekday, `HH:MM:SS`), without Horarios especiales. */
  weeklyHours: { weekday: number; opens_at: string; closes_at: string }[];
  /** Weekly Clases, without cancellations. */
  weeklyClasses: { name: string; instructor: string | null; weekday: number; starts_at: string; ends_at: string }[];
  /** Horario de atención from today to today + 30 (week + upcoming Horarios especiales). */
  openingHours: OpeningHoursSlot[];
  /** Clases from today to today + 6. Public rows omit `outside_opening_hours` (Administrador-only warning). */
  classes: ClassOccurrence[];
}

export class GymProfileError extends Error {}

/** Loads the profile, waiting for Render to wake up (the first visit after a while can take a minute). */
export async function fetchGymProfile({ onWaking }: { onWaking?: () => void } = {}): Promise<GymProfile> {
  let response: Response;
  try {
    response = await fetchWhileWaking((signal) => fetch(`${config.apiUrl}/public/gym-profile`, { signal }), {
      onRetry: onWaking,
    });
  } catch {
    throw new GymProfileError('No se pudo conectar con el servidor.');
  }
  if (!response.ok) throw new GymProfileError('No se pudo cargar la información del Gimnasio.');
  return (await response.json()) as GymProfile;
}

/** Path of the public profile page (without basePath). */
export const PROFILE_PATH = '/perfil/';

/** Absolute link to the public profile, e.g. `https://angelocg97.github.io/gym-admin-system/perfil/`. */
export function profileUrl(origin: string): string {
  return `${origin}${config.basePath}${PROFILE_PATH}`;
}

/** "1 día", "15 días". */
export function planDaysText(days: number): string {
  return days === 1 ? '1 día' : `${days} días`;
}

/** Text that goes with the link in the device's share sheet. */
export const SHARE_TITLE = 'Xtreme Center';
export const SHARE_TEXT = 'Conoce Xtreme Center: horarios, clases y precios.';
