import { config } from './config';
import { formatPhone, normalizePhone, whatsappUrl } from './phone';

/**
 * The Gimnasio's WhatsApp for "¿Olvidaste tu contraseña?" on the login page, from Hapi's public
 * `GET /public/gym-contact` (reads `gym_settings`). `null` when it is not configured or the server does
 * not answer: the link is then hidden.
 */
export async function fetchGymWhatsapp(): Promise<string | null> {
  try {
    const response = await fetch(`${config.apiUrl}/public/gym-contact`);
    if (!response.ok) return null;
    const body = (await response.json()) as { whatsapp?: unknown };
    return typeof body.whatsapp === 'string' && body.whatsapp.trim() ? body.whatsapp.trim() : null;
  } catch {
    return null;
  }
}

/**
 * WhatsApp chat with the Gimnasio asking to restablecer el acceso (CONTEXT.md: no self-service recovery).
 * Adds the Cliente's phone when what they typed in "Usuario o teléfono" is one.
 */
export function forgotPasswordUrl(gymWhatsapp: string, typedLogin = ''): string {
  const phone = normalizePhone(typedLogin);
  const text =
    'Hola, olvidé mi contraseña de la app de Xtreme Center. ¿Me pueden restablecer el acceso?' +
    (phone ? ` Mi teléfono es ${formatPhone(phone)}.` : '');
  return whatsappUrl(gymWhatsapp, text);
}
