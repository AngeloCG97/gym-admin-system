import type { ServerRoute } from '@hapi/hapi';
import type { GymContactStore } from '../gym/contact.ts';

/**
 * Public endpoints (no JWT), used before logging in:
 *   GET /public/gym-contact → { whatsapp: string | null }  ("¿Olvidaste tu contraseña?" on the login page)
 * Only exposes what the login page needs, never other settings.
 */
export function publicRoutes(deps: { gymContact: GymContactStore }): ServerRoute[] {
  return [
    {
      method: 'GET',
      path: '/public/gym-contact',
      options: { auth: false },
      handler: async () => ({ whatsapp: await deps.gymContact.whatsapp() }),
    },
  ];
}
