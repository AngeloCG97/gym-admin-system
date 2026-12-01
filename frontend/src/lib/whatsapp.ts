/**
 * WhatsApp links to Costa Rican numbers (8 digits, country code 506), e.g. the Gimnasio's WhatsApp from
 * `gym_settings.whatsapp_phone` for "¿Olvidaste tu contraseña?".
 */

/** Accepts `8888-7777`, `8888 7777` or `88887777` and returns the 8 digits, or null if it is not a CR number. */
export function parseCrPhone(input: string): string | null {
  const digits = input.replace(/[\s-]/g, '');
  return /^[0-9]{8}$/.test(digits) ? digits : null;
}

/** `88887777` → `8888-7777`. */
export function formatCrPhone(phone: string): string {
  return /^[0-9]{8}$/.test(phone) ? `${phone.slice(0, 4)}-${phone.slice(4)}` : phone;
}

/** `https://wa.me/50688887777`, with an optional prefilled message (`?text=…`). */
export function whatsappUrl(phone: string, text?: string): string {
  const digits = parseCrPhone(phone);
  if (!digits) throw new Error(`Número de WhatsApp inválido: ${phone}`);
  const url = `https://wa.me/506${digits}`;
  return text ? `${url}?text=${encodeURIComponent(text)}` : url;
}
