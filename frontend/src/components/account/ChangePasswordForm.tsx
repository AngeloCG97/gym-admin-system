'use client';

import Button from '@mui/material/Button';
import CircularProgress from '@mui/material/CircularProgress';
import Stack from '@mui/material/Stack';
import TextField from '@mui/material/TextField';
import { useMutation } from '@tanstack/react-query';
import { useState, type ChangeEvent, type FormEvent } from 'react';
import { useNotify } from '@/components/feedback/FeedbackProvider';
import { ApiError } from '@/lib/api';
import { changePassword, MIN_PASSWORD_LENGTH, passwordErrors } from '@/lib/password';

/**
 * Current + new + confirmation, for both roles: the "Cambiar contraseña" pages and the mandatory screen
 * of a Cliente with a Contraseña temporal. Calls `onChanged` after Hapi accepts the new password.
 */
export function ChangePasswordForm({
  currentLabel = 'Contraseña actual',
  submitLabel = 'Cambiar contraseña',
  onChanged,
}: {
  currentLabel?: string;
  submitLabel?: string;
  onChanged?: () => void;
}) {
  const notify = useNotify();
  const [fields, setFields] = useState({ currentPassword: '', newPassword: '', confirmPassword: '' });
  const [touched, setTouched] = useState(false);
  const [waking, setWaking] = useState(false);
  const errors = passwordErrors(fields);
  const shown = touched ? errors : {};

  const save = useMutation({
    mutationFn: () =>
      changePassword(fields.currentPassword, fields.newPassword, { onWaking: () => setWaking(true) }),
    onSuccess: () => {
      notify.success('Contraseña actualizada');
      setFields({ currentPassword: '', newPassword: '', confirmPassword: '' });
      setTouched(false);
      onChanged?.();
    },
    onError: (error) => notify.error(error instanceof ApiError ? error.message : 'No se pudo cambiar la contraseña'),
    onSettled: () => setWaking(false),
  });

  const onSubmit = (event: FormEvent) => {
    event.preventDefault();
    setTouched(true);
    if (Object.keys(errors).length === 0) save.mutate();
  };

  const field = (name: keyof typeof fields) => ({
    name,
    type: 'password',
    value: fields[name],
    onChange: (e: ChangeEvent<HTMLInputElement>) => setFields((f) => ({ ...f, [name]: e.target.value })),
    error: Boolean(shown[name]),
    fullWidth: true,
  });

  return (
    <Stack component="form" spacing={2.5} onSubmit={onSubmit} noValidate>
      <TextField
        label={currentLabel}
        autoComplete="current-password"
        helperText={shown.currentPassword}
        {...field('currentPassword')}
      />
      <TextField
        label="Nueva contraseña"
        autoComplete="new-password"
        helperText={shown.newPassword ?? `Al menos ${MIN_PASSWORD_LENGTH} caracteres`}
        {...field('newPassword')}
      />
      <TextField
        label="Repite la nueva contraseña"
        autoComplete="new-password"
        helperText={shown.confirmPassword}
        {...field('confirmPassword')}
      />
      <Button
        type="submit"
        variant="contained"
        size="large"
        disabled={save.isPending}
        startIcon={save.isPending ? <CircularProgress size={18} color="inherit" /> : undefined}
      >
        {waking ? 'Despertando el servidor…' : submitLabel}
      </Button>
    </Stack>
  );
}
