import type { HasuraRequest } from '../hasura.ts';

/** Reads the Gimnasio's WhatsApp (`gym_settings.whatsapp_phone`, a single row) for the public login page. */
export interface GymContactStore {
  /** The WhatsApp number, or `null` when the Administrador has not configured it. */
  whatsapp(): Promise<string | null>;
}

export function hasuraGymContactStore(request: HasuraRequest): GymContactStore {
  return {
    async whatsapp() {
      const data = await request<{ gym_settings: { whatsapp_phone: string | null }[] }>(
        `query GymContact { gym_settings(limit: 1) { whatsapp_phone } }`,
      );
      return data.gym_settings[0]?.whatsapp_phone?.trim() || null;
    },
  };
}
