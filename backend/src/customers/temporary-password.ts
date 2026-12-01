import { randomInt } from 'node:crypto';

/**
 * Characters of a Contraseña temporal: lowercase (easy to type on a phone) and digits, without the
 * ambiguous ones (0/o, 1/l/i). Uppercase is not used at all, so O and I cannot appear either.
 */
export const TEMPORARY_PASSWORD_ALPHABET = '23456789abcdefghjkmnpqrstuvwxyz';
export const TEMPORARY_PASSWORD_LENGTH = 6;

/** Random Contraseña temporal (crypto RNG). Returned to the Administrador once; only its hash is stored. */
export function generateTemporaryPassword(random: (max: number) => number = randomInt): string {
  let password = '';
  for (let i = 0; i < TEMPORARY_PASSWORD_LENGTH; i++) {
    password += TEMPORARY_PASSWORD_ALPHABET[random(TEMPORARY_PASSWORD_ALPHABET.length)];
  }
  return password;
}
