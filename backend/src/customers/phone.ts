/**
 * Costa Rica phone of a Cliente: stored as exactly 8 digits (`customer.phone`, CHECK `^[0-9]{8}$`).
 * Keep in sync with `frontend/src/lib/phone.ts` (same rules). T03's login uses it for the Cliente's phone.
 */

/**
 * Normalizes what a person typed to 8 digits, or `null` if it is not a valid phone.
 * Accepts spaces, dashes, dots and parentheses (`8888-8888`, `8888 8888`) and the country code
 * (`+506 8888 8888`, `506-8888-8888`).
 */
export function normalizePhone(input: string): string | null {
  const compact = input.replace(/[\s\-.()]/g, '');
  const match = /^(?:\+?506)?(\d{8})$/.exec(compact);
  return match ? match[1]! : null;
}

/** `88888888` → `8888-8888` (for messages). */
export function formatPhone(phone: string): string {
  return /^\d{8}$/.test(phone) ? `${phone.slice(0, 4)}-${phone.slice(4)}` : phone;
}
