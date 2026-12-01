import type { ReactNode } from 'react';
import { AppShell } from '@/components/layout/AppShell';
import { AuthGuard } from '@/components/layout/AuthGuard';
import type { Role } from '@/lib/session';

const ROLES: readonly Role[] = ['administrator'];

/** Every page under src/app/(app)/ is the Administrador's: requires an `administrator` session and gets the menu layout. */
export default function AdminLayout({ children }: { children: ReactNode }) {
  return (
    <AuthGuard roles={ROLES}>
      <AppShell>{children}</AppShell>
    </AuthGuard>
  );
}
