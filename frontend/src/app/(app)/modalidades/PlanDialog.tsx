'use client';

import Button from '@mui/material/Button';
import Dialog from '@mui/material/Dialog';
import DialogActions from '@mui/material/DialogActions';
import DialogContent from '@mui/material/DialogContent';
import DialogTitle from '@mui/material/DialogTitle';
import InputAdornment from '@mui/material/InputAdornment';
import Stack from '@mui/material/Stack';
import TextField from '@mui/material/TextField';
import useMediaQuery from '@mui/material/useMediaQuery';
import { useTheme } from '@mui/material/styles';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useState, type FormEvent } from 'react';
import { useNotify } from '@/components/feedback/FeedbackProvider';
import { GraphQLRequestError, gqlRequest } from '@/lib/graphql';
import { INSERT_PLAN, UPDATE_PLAN, validatePlanForm, type Plan, type PlanValues } from './plans';

/**
 * Create (no `plan`) or edit a Modalidad. Give it a `key` that changes per opening so its fields reset.
 */
export function PlanDialog({ open, plan, onClose }: { open: boolean; plan?: Plan; onClose: () => void }) {
  const theme = useTheme();
  const fullScreen = useMediaQuery(theme.breakpoints.down('sm'));
  const qc = useQueryClient();
  const notify = useNotify();

  const [name, setName] = useState(plan?.name ?? '');
  const [days, setDays] = useState(plan ? String(plan.days) : '');
  const [price, setPrice] = useState(plan ? String(plan.price).replace('.', ',') : '');
  const [touched, setTouched] = useState(false);
  const [nameTaken, setNameTaken] = useState<string | null>(null);

  const { values, errors } = validatePlanForm({ name, days, price });
  const nameError = errors?.name ?? (nameTaken !== null && nameTaken === name.trim() ? 'Ya existe una Modalidad con ese nombre' : undefined);

  const save = useMutation({
    mutationFn: (v: PlanValues) =>
      plan ? gqlRequest(UPDATE_PLAN, { id: plan.id, set: v }) : gqlRequest(INSERT_PLAN, { object: v }),
    onSuccess: () => {
      notify.success(plan ? 'Modalidad guardada' : 'Modalidad creada');
      qc.invalidateQueries({ queryKey: ['plans'] });
      onClose();
    },
    onError: (error, v) => {
      if (error instanceof GraphQLRequestError && error.code === 'constraint-violation') setNameTaken(v.name);
      else notify.error('No se pudo guardar la Modalidad');
    },
  });

  const submit = (event: FormEvent) => {
    event.preventDefault();
    setTouched(true);
    if (values && !nameError) save.mutate(values);
  };

  return (
    <Dialog open={open} onClose={onClose} fullScreen={fullScreen} maxWidth="xs" fullWidth>
      <form onSubmit={submit} noValidate>
        <DialogTitle>{plan ? 'Editar Modalidad' : 'Nueva Modalidad'}</DialogTitle>
        <DialogContent>
          <Stack spacing={2} sx={{ pt: 1 }}>
            <TextField
              label="Nombre"
              value={name}
              onChange={(e) => setName(e.target.value)}
              error={(touched || nameTaken !== null) && !!nameError}
              helperText={(touched || nameTaken !== null) && nameError ? nameError : 'P. ej. Mensual, Quincenal, Semanal, Diario'}
              autoFocus
              required
              fullWidth
            />
            <TextField
              label="Días"
              value={days}
              onChange={(e) => setDays(e.target.value)}
              error={touched && !!errors?.days}
              helperText={touched && errors?.days ? errors.days : 'Días corridos que cubre cada Pago'}
              slotProps={{ htmlInput: { inputMode: 'numeric' } }}
              required
              fullWidth
            />
            <TextField
              label="Precio"
              value={price}
              onChange={(e) => setPrice(e.target.value)}
              error={touched && !!errors?.price}
              helperText={touched && errors?.price ? errors.price : undefined}
              slotProps={{
                htmlInput: { inputMode: 'decimal' },
                input: { startAdornment: <InputAdornment position="start">₡</InputAdornment> },
              }}
              required
              fullWidth
            />
          </Stack>
        </DialogContent>
        <DialogActions>
          <Button onClick={onClose} color="inherit">
            Cancelar
          </Button>
          <Button type="submit" variant="contained" loading={save.isPending}>
            Guardar
          </Button>
        </DialogActions>
      </form>
    </Dialog>
  );
}
