'use client';

import { useRouter } from 'next/navigation';
import { createContext, useContext, useEffect, useState, type ReactNode } from 'react';
import { Loading } from '@/components/feedback/Loading';
import { clearSession, getSession, tokenExpiry, type Role, type Session } from '@/lib/session';

const SessionContext = createContext<Session | null>(null);

/** The current session; only usable inside <AuthGuard> (every page under src/app/(app)/). */
export function useSession(): Session {
  const session = useContext(SessionContext);
  if (!session) throw new Error('useSession must be used inside <AuthGuard>');
  return session;
}

/**
 * Renders children only with a valid (non-expired) session whose role is in `roles`; otherwise goes to
 * /login. Also logs out automatically when the token expires while the app is open.
 * Each layout passes the roles it serves (`(app)/` = `administrator`); T03 adds the Cliente's layout with `customer`.
 */
export function AuthGuard({ roles, children }: { roles: readonly Role[]; children: ReactNode }) {
  const router = useRouter();
  const [session, setSession] = useState<Session | null>(null);

  useEffect(() => {
    const current = getSession();
    if (!current || !roles.includes(current.role)) {
      clearSession();
      router.replace('/login/');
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
  return <SessionContext.Provider value={session}>{children}</SessionContext.Provider>;
}
