'use client';

import Button from '@mui/material/Button';
import Dialog from '@mui/material/Dialog';
import DialogActions from '@mui/material/DialogActions';
import DialogContent from '@mui/material/DialogContent';
import DialogTitle from '@mui/material/DialogTitle';
import MenuItem from '@mui/material/MenuItem';
import Stack from '@mui/material/Stack';
import TextField from '@mui/material/TextField';
import useMediaQuery from '@mui/material/useMediaQuery';
import { useTheme } from '@mui/material/styles';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useState, type ChangeEvent } from 'react';
import { PLANS_QUERY, formatDays, type PlansData } from '@/app/(app)/modalidades/plans';
import { useNotify } from '@/components/feedback/FeedbackProvider';
import { ApiError, apiPost } from '@/lib/api';
import { todayIso } from '@/lib/dates';
import { GraphQLRequestError, gqlRequest } from '@/lib/graphql';
import { formatColones } from '@/lib/money';
import {
  customerToForm,
  emptyCustomerForm,
  isDuplicatePhoneError,
  toCreatePayload,
  toUpdateSet,
  validateCustomerForm,
  type Customer,
  type CustomerForm,
} from './customers';
import type { TemporaryPassword } from './TemporaryPasswordDialog';

const UPDATE_CUSTOMER = `mutation UpdateCustomer($id: uuid!, $set: customer_set_input!) {
  update_customer_by_pk(pk_columns: { id: $id }, _set: $set) { id }
}`;

/**
 * Create (no `customer`) or edit (with `customer`) a Cliente. Creating goes through Hapi (`POST /customers`),
 * which generates the Contraseña temporal and hands it to `onCreated`; editing never touches the password.
 * Mount with a `key` to reset state.
 */
export function CustomerDialog({
  customer,
  onClose,
  onCreated,
}: {
  customer?: Customer;
  onClose: () => void;
  onCreated?: (created: TemporaryPassword & { id: string }) => void;
}) {
  const theme = useTheme();
  const fullScreen = useMediaQuery(theme.breakpoints.down('sm'));
  const qc = useQueryClient();
  const notify = useNotify();
  const plans = useQuery({ queryKey: ['plans'], queryFn: () => gqlRequest<PlansData>(PLANS_QUERY) });

  const [form, setForm] = useState<CustomerForm>(customer ? customerToForm(customer) : emptyCustomerForm());
  const [touched, setTouched] = useState(false);
  const [waking, setWaking] = useState(false);
  const errors = validateCustomerForm(form, todayIso());
  const shownErrors = touched ? errors : {};

  const field = (key: keyof CustomerForm) => ({
    value: form[key],
    onChange: (e: ChangeEvent<HTMLInputElement>) => setForm((f) => ({ ...f, [key]: e.target.value })),
    error: Boolean(shownErrors[key]),
    helperText: shownErrors[key],
  });

  const save = useMutation({
    mutationFn: async () => {
      if (customer) {
        await gqlRequest(UPDATE_CUSTOMER, { id: customer.id, set: toUpdateSet(form) });
        return null;
      }
      const payload = toCreatePayload(form);
      const created = await apiPost<{ id: string; temporaryPassword: string }>('/customers', payload, {
        onWaking: () => setWaking(true),
      });
      return { id: created.id, name: payload.name, phone: payload.phone, password: created.temporaryPassword };
    },
    onSuccess: (created) => {
      qc.invalidateQueries({ queryKey: ['customers'] });
      qc.invalidateQueries({ queryKey: ['customer'] });
      if (created) {
        notify.success('Cliente creado');
        onCreated?.(created);
      } else {
        notify.success('Cliente actualizado');
      }
      onClose();
    },
    onError: (error) => {
      if (error instanceof ApiError) notify.error(error.message);
      else if (error instanceof GraphQLRequestError && isDuplicatePhoneError(error)) {
        notify.error('Ya existe un Cliente con ese teléfono');
      } else notify.error('No se pudo guardar el Cliente');
    },
    onSettled: () => setWaking(false),
  });

  const submit = () => {
    setTouched(true);
    if (Object.keys(errors).length === 0) save.mutate();
  };

  return (
    <Dialog open onClose={onClose} fullScreen={fullScreen} fullWidth maxWidth="sm">
      <DialogTitle>{customer ? 'Editar Cliente' : 'Nuevo Cliente'}</DialogTitle>
      <DialogContent>
        <Stack spacing={2} sx={{ pt: 1 }}>
          <TextField label="Nombre" {...field('name')} autoFocus required />
          <TextField
            label="Teléfono"
            {...field('phone')}
            helperText={shownErrors.phone ?? 'Con este número inicia sesión'}
            required
            slotProps={{ htmlInput: { inputMode: 'tel', autoComplete: 'off' } }}
          />
          <TextField label="Cédula" {...field('nationalId')} />
          <TextField
            label="Fecha de nacimiento"
            type="date"
            {...field('birthDate')}
            slotProps={{ inputLabel: { shrink: true }, htmlInput: { max: todayIso() } }}
          />
          <TextField
            select
            label="Modalidad habitual"
            {...field('usualPlanId')}
            // The saved Modalidad may not be loaded yet: show it empty until the list arrives.
            value={plans.data?.plan.some((p) => p.id === form.usualPlanId) ? form.usualPlanId : ''}
            helperText="Se preselecciona al registrar sus Pagos"
          >
            <MenuItem value="">
              <em>Ninguna</em>
            </MenuItem>
            {(plans.data?.plan ?? []).map((p) => (
              <MenuItem key={p.id} value={p.id}>
                {p.name} · {formatDays(p.days)} · {formatColones(p.price)}
              </MenuItem>
            ))}
          </TextField>
          <TextField label="Contacto de emergencia" {...field('emergencyContactName')} />
          <TextField
            label="Teléfono del contacto de emergencia"
            {...field('emergencyContactPhone')}
            slotProps={{ htmlInput: { inputMode: 'tel', autoComplete: 'off' } }}
          />
          <TextField
            label="Notas"
            {...field('notes')}
            helperText="Solo las ve el Administrador"
            multiline
            minRows={2}
          />
        </Stack>
      </DialogContent>
      <DialogActions>
        <Button onClick={onClose}>Cancelar</Button>
        <Button variant="contained" onClick={submit} disabled={save.isPending}>
          {waking ? 'Despertando el servidor…' : 'Guardar'}
        </Button>
      </DialogActions>
    </Dialog>
  );
}
