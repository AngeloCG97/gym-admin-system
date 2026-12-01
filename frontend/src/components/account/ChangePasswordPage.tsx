'use client';

import Paper from '@mui/material/Paper';
import { PageHeader } from '@/components/layout/PageHeader';
import { ChangePasswordForm } from './ChangePasswordForm';

/** "Cambiar contraseña" of the menu; the same page for both roles (`/cambiar-contrasena/`, `/cliente/cambiar-contrasena/`). */
export function ChangePasswordPage() {
  return (
    <>
      <PageHeader title="Cambiar contraseña" />
      <Paper variant="outlined" sx={{ p: { xs: 2, sm: 3 }, maxWidth: 480 }}>
        <ChangePasswordForm />
      </Paper>
    </>
  );
}
