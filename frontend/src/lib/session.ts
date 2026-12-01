/**
 * The session is the JWT issued by Hapi (POST /auth/login), kept in
 * localStorage so it survives reloads until it expires (12 h by default).
 */
const STORAGE_KEY = 'xtreme.session';

/** Hasura role of the session (backend/src/auth/tokens.ts): the Administrador or a Cliente. */
// Never `admin`: that is Hasura's superuser role (see backend/src/auth/tokens.ts).
export const ROLES = ['administrator', 'customer'] as const;
export type Role = (typeof ROLES)[number];

export interface Session {
  token: string;
  /** ISO-8601, from the login response. */
  expiresAt: string;
  /** From the login response; decides which menu/layout the user gets. */
  role: Role;
  /**
   * From the login response: the Cliente is using a Contraseña temporal and must choose a new password
   * before anything else (AuthGuard shows only that screen). Missing in sessions saved before T03 = false.
   */
  mustChangePassword?: boolean;
}

/** Start page of each role: the Administrador's pages live in `(app)/`, the Cliente's under `/cliente/`. */
export const HOME_BY_ROLE: Record<Role, string> = {
  administrator: '/',
  customer: '/cliente/',
};

/** Reads `exp` (seconds) from a JWT without verifying it; Hasura does the verification. */
export function tokenExpiry(token: string): Date | null {
  try {
    const payload = token.split('.')[1];
    if (!payload) return null;
    const json = JSON.parse(atob(payload.replace(/-/g, '+').replace(/_/g, '/')));
    return typeof json.exp === 'number' ? new Date(json.exp * 1000) : null;
  } catch {
    return null;
  }
}

export function isSessionValid(session: Session | null, now: Date = new Date()): session is Session {
  if (!session || !(ROLES as readonly string[]).includes(session.role)) return false;
  const expiry = tokenExpiry(session.token);
  return expiry !== null && expiry.getTime() > now.getTime();
}

export function getSession(): Session | null {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    const session = raw ? (JSON.parse(raw) as Session) : null;
    return isSessionValid(session) ? session : null;
  } catch {
    return null;
  }
}

export function saveSession(session: Session): void {
  localStorage.setItem(STORAGE_KEY, JSON.stringify(session));
}

export function clearSession(): void {
  localStorage.removeItem(STORAGE_KEY);
}
