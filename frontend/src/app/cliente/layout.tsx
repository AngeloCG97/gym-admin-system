import type { ReactNode } from 'react';
import { AppShell } from '@/components/layout/AppShell';
import { AuthGuard } from '@/components/layout/AuthGuard';
import type { Role } from '@/lib/session';

const ROLES: readonly Role[] = ['customer'];

/**
 * Every page under src/app/cliente/ (`/cliente/...`) is the Cliente's: requires a `customer` session and gets
 * the Cliente's menu (`CUSTOMER_NAV_ITEMS`). An Administrador session is sent back to `/`.
 */
export default function CustomerLayout({ children }: { children: ReactNode }) {
  return (
    <AuthGuard roles={ROLES}>
      <AppShell>{children}</AppShell>
    </AuthGuard>
  );
}
