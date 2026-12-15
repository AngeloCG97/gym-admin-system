import type { ServerRoute } from '@hapi/hapi';
import type { GymContactStore } from '../gym/contact.ts';
import type { GymProfileStore } from '../gym/profile.ts';
import { costaRicaClock } from '../notifications/messages.ts';

/**
 * Public endpoints (no JWT), used before logging in:
 *   GET /public/gym-contact → { whatsapp: string | null }  ("¿Olvidaste tu contraseña?" on the login page)
 *   GET /public/gym-profile → GymProfile  (public page /perfil/ that the Administrador shares)
 * Only public data of the Gimnasio, never Clientes, Pagos or other settings.
 */
export function publicRoutes(deps: { gymContact: GymContactStore; gymProfile: GymProfileStore; now?: () => Date }): ServerRoute[] {
  const now = deps.now ?? (() => new Date());
  return [
    {
      method: 'GET',
      path: '/public/gym-contact',
      options: { auth: false },
      handler: async () => ({ whatsapp: await deps.gymContact.whatsapp() }),
    },
    {
      method: 'GET',
      path: '/public/gym-profile',
      options: { auth: false },
      // Dates are Costa Rica's (the Gimnasio's), whatever the server's time zone.
      handler: async () => deps.gymProfile.profile(costaRicaClock(now()).today),
    },
  ];
}
