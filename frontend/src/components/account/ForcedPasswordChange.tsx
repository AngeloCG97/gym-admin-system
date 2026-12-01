'use client';

import Box from '@mui/material/Box';
import Button from '@mui/material/Button';
import Paper from '@mui/material/Paper';
import Stack from '@mui/material/Stack';
import Typography from '@mui/material/Typography';
import { useRouter } from 'next/navigation';
import { Logo } from '@/components/layout/Logo';
import { clearSession } from '@/lib/session';
import { ChangePasswordForm } from './ChangePasswordForm';

/**
 * Mandatory screen (no menu, nothing else) while the session has `mustChangePassword`: a Cliente who
 * entered with a Contraseña temporal chooses their own password before using the app. Rendered by AuthGuard.
 */
export function ForcedPasswordChange({ onChanged }: { onChanged: () => void }) {
  const router = useRouter();

  const logout = () => {
    clearSession();
    router.replace('/login/');
  };

  return (
    <Box sx={{ minHeight: '100dvh', display: 'grid', placeItems: 'center', p: 2 }}>
      <Paper variant="outlined" sx={{ width: '100%', maxWidth: 400, p: { xs: 3, sm: 4 } }}>
        <Stack spacing={2.5}>
          <Box sx={{ display: 'flex', justifyContent: 'center', pb: 1 }}>
            <Logo height={52} />
          </Box>
          <Typography variant="h5" component="h1" align="center">
            Crea tu contraseña
          </Typography>
          <Typography color="text.secondary" align="center">
            Entraste con una contraseña temporal. Elige una contraseña propia para continuar.
          </Typography>
          <ChangePasswordForm currentLabel="Contraseña temporal" submitLabel="Guardar y continuar" onChanged={onChanged} />
          <Button onClick={logout} color="inherit">
            Cerrar sesión
          </Button>
        </Stack>
      </Paper>
    </Box>
  );
}
