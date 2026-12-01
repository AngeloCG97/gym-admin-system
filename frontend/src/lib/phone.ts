/**
 * Costa Rica phones (8 digits). Stored normalized (`customer.phone` = `88887777`), shown as `8888-7777`.
 * Same rules as `backend/src/customers/phone.ts` (keep in sync).
 */

/**
 * What a person typed → 8 digits, or `null` if it is not a valid phone. Accepts spaces, dashes, dots,
 * parentheses and the country code (`+506 8888-7777`).
 */
export function normalizePhone(input: string): string | null {
  const compact = input.replace(/[\s\-.()]/g, '');
  const match = /^(?:\+?506)?(\d{8})$/.exec(compact);
  return match ? match[1]! : null;
}

/** `88887777` → `8888-7777`; anything else is returned as is. */
export function formatPhone(phone: string): string {
  return /^\d{8}$/.test(phone) ? `${phone.slice(0, 4)}-${phone.slice(4)}` : phone;
}

/** WhatsApp chat with a Costa Rica phone (`https://wa.me/50688887777`), optionally with a prefilled message. */
export function whatsappUrl(phone: string, text?: string): string {
  const digits = normalizePhone(phone) ?? phone.replace(/\D/g, '');
  const url = `https://wa.me/506${digits}`;
  return text ? `${url}?text=${encodeURIComponent(text)}` : url;
}
