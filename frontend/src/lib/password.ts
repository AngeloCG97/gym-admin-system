import { apiPost } from './api';

/** Same rule as Hapi (`POST /auth/change-password`): at least 6 characters, nothing else. */
export const MIN_PASSWORD_LENGTH = 6;

export interface NewPasswordFields {
  currentPassword: string;
  newPassword: string;
  confirmPassword: string;
}

/** Validation messages per field of the change-password form (empty object = valid). */
export function passwordErrors(fields: NewPasswordFields): Partial<Record<keyof NewPasswordFields, string>> {
  const errors: Partial<Record<keyof NewPasswordFields, string>> = {};
  if (!fields.currentPassword) errors.currentPassword = 'Escribe tu contraseña actual';
  if (fields.newPassword.length < MIN_PASSWORD_LENGTH) {
    errors.newPassword = `Debe tener al menos ${MIN_PASSWORD_LENGTH} caracteres`;
  }
  if (fields.confirmPassword !== fields.newPassword) errors.confirmPassword = 'Las contraseñas no coinciden';
  return errors;
}

/** Changes the password of the logged-in user (Administrador or Cliente). Throws `ApiError` with Hapi's message. */
export function changePassword(
  currentPassword: string,
  newPassword: string,
  options: { onWaking?: () => void } = {},
): Promise<{ mustChangePassword: false }> {
  return apiPost('/auth/change-password', { currentPassword, newPassword }, options);
}
