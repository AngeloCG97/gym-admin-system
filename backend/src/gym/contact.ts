import type { HasuraRequest } from '../hasura.ts';

/** Reads the Gimnasio's WhatsApp (`gym_settings`, one row; T08) for the public login page. */
export interface GymContactStore {
  /** The WhatsApp number, or `null` when it is not configured (or `gym_settings` does not exist yet). */
  whatsapp(): Promise<string | null>;
}

/**
 * Hasura answers "field 'gym_settings' not found in type: 'query_root'" (or "field 'whatsapp' not found in type")
 * while T08's table/column is not there: that is "not configured", not an error.
 */
const NOT_TRACKED = /not found in type/;

export function hasuraGymContactStore(request: HasuraRequest): GymContactStore {
  return {
    async whatsapp() {
      try {
        const data = await request<{ gym_settings: { whatsapp: string | null }[] }>(
          `query GymContact { gym_settings(limit: 1) { whatsapp } }`,
        );
        return data.gym_settings[0]?.whatsapp?.trim() || null;
      } catch (error) {
        if (error instanceof Error && NOT_TRACKED.test(error.message)) return null;
        throw error;
      }
    },
  };
}
