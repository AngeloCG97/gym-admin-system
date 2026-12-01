import Boom from '@hapi/boom';
import { jwtVerify, SignJWT } from 'jose';

/**
 * Hasura roles issued by Hapi: `administrator` (the Administrador) and `customer` (a Cliente).
 * Each token carries exactly one role.
 *
 * Never issue the role `admin`: it is Hasura's built-in superuser role, so a JWT with it skips every
 * permission (it could read `admin_user` and the password hashes). The Administrador's role is
 * `administrator`, with explicit permissions on each table like any other role.
 */
export const ADMIN_ROLE = 'administrator';
export const CUSTOMER_ROLE = 'customer';
export const ROLES = [ADMIN_ROLE, CUSTOMER_ROLE] as const;
export type Role = (typeof ROLES)[number];

export const HASURA_CLAIMS_NAMESPACE = 'https://hasura.io/jwt/claims';

export interface AccessToken {
  token: string;
  /** ISO-8601 timestamp. */
  expiresAt: string;
  role: Role;
}

/** Who a token belongs to: `id` becomes `X-Hasura-User-Id` (`admin_user.id`, or `customer.id` for `customer`). */
export interface Principal {
  id: string;
  /** Display name (`name` claim): the username of the Administrador or the name of the Cliente. */
  name: string;
  role: Role;
}

export async function signAccessToken(
  principal: Principal,
  options: { secret: string; expiresInSeconds: number; now?: Date },
): Promise<AccessToken> {
  const issuedAt = Math.floor((options.now ?? new Date()).getTime() / 1000);
  const expiresAt = issuedAt + options.expiresInSeconds;

  const token = await new SignJWT({
    name: principal.name,
    [HASURA_CLAIMS_NAMESPACE]: {
      'x-hasura-default-role': principal.role,
      'x-hasura-allowed-roles': [principal.role],
      'x-hasura-user-id': principal.id,
    },
  })
    .setProtectedHeader({ alg: 'HS256', typ: 'JWT' })
    .setSubject(principal.id)
    .setIssuedAt(issuedAt)
    .setExpirationTime(expiresAt)
    .sign(new TextEncoder().encode(options.secret));

  return { token, expiresAt: new Date(expiresAt * 1000).toISOString(), role: principal.role };
}

function isRole(value: unknown): value is Role {
  return (ROLES as readonly unknown[]).includes(value);
}

/**
 * Checks the `Authorization: Bearer <jwt>` header of a request to Hapi (signature, expiry and role).
 * Use it at the start of every handler that is not public:
 * `const { id } = await requireRole(request.headers.authorization, deps.jwt.secret, [ADMIN_ROLE]);`
 */
export async function requireRole(
  authorization: string | undefined,
  secret: string,
  allowed: readonly Role[],
): Promise<{ id: string; role: Role }> {
  const match = /^Bearer (.+)$/i.exec(authorization ?? '');
  if (!match) throw Boom.unauthorized('Sesión requerida');
  let payload;
  try {
    ({ payload } = await jwtVerify(match[1]!, new TextEncoder().encode(secret), { algorithms: ['HS256'] }));
  } catch {
    throw Boom.unauthorized('Sesión inválida o expirada');
  }
  const claims = payload[HASURA_CLAIMS_NAMESPACE] as Record<string, unknown> | undefined;
  const role = claims?.['x-hasura-default-role'];
  const id = claims?.['x-hasura-user-id'];
  if (!isRole(role) || typeof id !== 'string') throw Boom.unauthorized('Sesión inválida o expirada');
  if (!allowed.includes(role)) throw Boom.forbidden('No tienes permiso para esta acción');
  return { id, role };
}
