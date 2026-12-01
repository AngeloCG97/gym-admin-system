import Boom from '@hapi/boom';
import type { ServerRoute } from '@hapi/hapi';
import Joi from 'joi';
import type { Account, AccountStore } from '../auth/accounts.ts';
import { DUMMY_PASSWORD_HASH, hashPassword, verifyPassword } from '../auth/passwords.ts';
import { ROLES, requireRole, signAccessToken } from '../auth/tokens.ts';
import { normalizePhone } from '../customers/phone.ts';

/**
 * Login and password change for both roles:
 *   POST /auth/login           { username, password } → { token, expiresAt, role, mustChangePassword }
 *   POST /auth/change-password { currentPassword, newPassword } → { mustChangePassword: false }
 * `username` is the Administrador's username or the Cliente's phone (any format `normalizePhone` accepts).
 */

/** Same message for unknown user/phone and wrong password, so accounts cannot be probed. */
export const INVALID_CREDENTIALS_MESSAGE = 'Usuario o contraseña incorrectos';
export const MIN_PASSWORD_LENGTH = 6;
export const WRONG_CURRENT_PASSWORD_MESSAGE = 'La contraseña actual no es correcta';

interface LoginPayload {
  username: string;
  password: string;
}

interface ChangePasswordPayload {
  currentPassword: string;
  newPassword: string;
}

const changePasswordSchema = Joi.object<ChangePasswordPayload>({
  currentPassword: Joi.string().max(200).required().error(new Error('Escribe tu contraseña actual')),
  newPassword: Joi.string()
    .min(MIN_PASSWORD_LENGTH)
    .max(200)
    .required()
    .error(new Error(`La nueva contraseña debe tener al menos ${MIN_PASSWORD_LENGTH} caracteres`)),
});

/**
 * The Administrador by username first; otherwise, if it looks like a phone, the Cliente with that phone.
 * (A username made of 8 digits would win over a Cliente's phone; the initial one is not.)
 */
async function findAccount(accounts: AccountStore, login: string): Promise<Account | null> {
  const admin = await accounts.findAdminByUsername(login);
  if (admin) return admin;
  const phone = normalizePhone(login);
  return phone ? accounts.findCustomerByPhone(phone) : null;
}

export function authRoutes(deps: {
  accounts: AccountStore;
  jwt: { secret: string; expiresInSeconds: number };
}): ServerRoute[] {
  return [
    {
      method: 'POST',
      path: '/auth/login',
      options: {
        auth: false,
        validate: {
          payload: Joi.object<LoginPayload>({
            username: Joi.string().trim().max(200).required(),
            password: Joi.string().max(200).required(),
          }),
          failAction: () => {
            throw Boom.badRequest('Usuario y contraseña son obligatorios');
          },
        },
      },
      handler: async (request) => {
        const { username, password } = request.payload as LoginPayload;
        const account = await findAccount(deps.accounts, username);
        // Always one bcrypt comparison (dummy hash when the account does not exist): same timing.
        const valid = await verifyPassword(password, account?.passwordHash ?? DUMMY_PASSWORD_HASH);
        if (!account || !valid) throw Boom.unauthorized(INVALID_CREDENTIALS_MESSAGE);
        const token = await signAccessToken({ id: account.id, name: account.name, role: account.role }, deps.jwt);
        return { ...token, mustChangePassword: account.mustChangePassword };
      },
    },
    {
      method: 'POST',
      path: '/auth/change-password',
      options: { auth: false },
      handler: async (request) => {
        const { id, role } = await requireRole(request.headers.authorization as string | undefined, deps.jwt.secret, ROLES);
        const { value, error } = changePasswordSchema.validate(request.payload ?? {}, { stripUnknown: true });
        if (error) throw Boom.badRequest(error.message || 'Datos inválidos');
        const { currentPassword, newPassword } = value as ChangePasswordPayload;

        const account = await deps.accounts.findById(role, id);
        // The token's account no longer exists (e.g. a deleted Cliente): the session is no longer valid.
        if (!account) throw Boom.unauthorized('Sesión inválida o expirada');
        if (!(await verifyPassword(currentPassword, account.passwordHash))) {
          // 400, not 401: the session is fine, and the frontend sends 401 back to the login.
          throw Boom.badRequest(WRONG_CURRENT_PASSWORD_MESSAGE);
        }
        if (!(await deps.accounts.updatePassword(role, id, await hashPassword(newPassword)))) {
          throw Boom.unauthorized('Sesión inválida o expirada');
        }
        return { mustChangePassword: false };
      },
    },
  ];
}
