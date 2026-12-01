/**
 * Datos del Gimnasio (`gym_settings`, a single row): readable by `administrator` and `customer`, editable by
 * `administrator`. Build the WhatsApp link with `whatsappUrl` (`@/lib/whatsapp`); hide it when the number is null.
 */
export interface GymSettings {
  whatsapp_phone: string | null;
  address: string | null;
}

export const GYM_SETTINGS_QUERY = `query GymSettings { gym_settings(limit: 1) { whatsapp_phone address } }`;
export interface GymSettingsData {
  gym_settings: GymSettings[];
}
