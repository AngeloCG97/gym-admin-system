'use client';

import { useRouter } from 'next/navigation';
import { createContext, useContext, useEffect, useState, type ReactNode } from 'react';
import { ForcedPasswordChange } from '@/components/account/ForcedPasswordChange';
import { Loading } from '@/components/feedback/Loading';
import { clearSession, getSession, HOME_BY_ROLE, saveSession, tokenExpiry, type Role, type Session } from '@/lib/session';

const SessionContext = createContext<Session | null>(null);

/** The current session; only usable inside <AuthGuard> (every page under src/app/(app)/ and src/app/cliente/). */
export function useSession(): Session {
  const session = useContext(SessionContext);
  if (!session) throw new Error('useSession must be used inside <AuthGuard>');
  return session;
}

/**
 * Renders children only with a valid (non-expired) session whose role is in `roles`. Without a session it
 * goes to /login; with another role's session it goes to that role's start page (`HOME_BY_ROLE`), so the
 * Administrador never renders a Cliente route nor the other way around. While the session has
 * `mustChangePassword` it renders only the mandatory password screen. Also logs out automatically when the
 * token expires while the app is open.
 * Each layout passes the roles it serves: `(app)/` = `administrator`, `cliente/` = `customer`.
 */
export function AuthGuard({ roles, children }: { roles: readonly Role[]; children: ReactNode }) {
  const router = useRouter();
  const [session, setSession] = useState<Session | null>(null);

  useEffect(() => {
    const current = getSession();
    if (!current) {
      clearSession();
      router.replace('/login/');
      return;
    }
    if (!roles.includes(current.role)) {
      router.replace(HOME_BY_ROLE[current.role]);
      return;
    }
    // localStorage is only readable after mount (static export), hence the effect.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setSession(current);

    const msUntilExpiry = (tokenExpiry(current.token)?.getTime() ?? 0) - Date.now();
    const timer = setTimeout(
      () => {
        clearSession();
        router.replace('/login/');
      },
      Math.min(msUntilExpiry, 2 ** 31 - 1),
    );
    return () => clearTimeout(timer);
  }, [router, roles]);

  if (!session) return <Loading fullScreen />;
  if (session.mustChangePassword) {
    return (
      <ForcedPasswordChange
        onChanged={() => {
          const updated = { ...session, mustChangePassword: false };
          saveSession(updated);
          setSession(updated);
        }}
      />
    );
  }
  return <SessionContext.Provider value={session}>{children}</SessionContext.Provider>;
}
