'use client';

import Alert from '@mui/material/Alert';
import Autocomplete from '@mui/material/Autocomplete';
import Button from '@mui/material/Button';
import Dialog from '@mui/material/Dialog';
import DialogActions from '@mui/material/DialogActions';
import DialogContent from '@mui/material/DialogContent';
import DialogTitle from '@mui/material/DialogTitle';
import InputAdornment from '@mui/material/InputAdornment';
import MenuItem from '@mui/material/MenuItem';
import Stack from '@mui/material/Stack';
import TextField from '@mui/material/TextField';
import useMediaQuery from '@mui/material/useMediaQuery';
import { useTheme } from '@mui/material/styles';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { PLANS_QUERY, formatDays, type PlansData } from '@/app/(app)/modalidades/plans';
import { useNotify } from '@/components/feedback/FeedbackProvider';
import {
  PAYMENT_CHAIN_QUERY,
  PAYMENT_CUSTOMERS_QUERY,
  PAYMENT_QUERY_KEYS,
  REGISTER_PAYMENT,
  type PaymentCustomer,
} from '@/graphql/payments';
import { formatDate, todayIso } from '@/lib/dates';
import { GraphQLRequestError, gqlRequest } from '@/lib/graphql';
import { formatColones } from '@/lib/money';
import { amountInputText, previewRegistration, validatePaymentForm, type ChainPayment } from '@/lib/payments';
import { formatPhone } from '@/lib/phone';

/**
 * "Registrar Pago". With `customer` (ficha del Cliente, panel) the Cliente is fixed; without it (/pagos/) the
 * Administrador chooses one. Preselects the Cliente's Modalidad habitual, fills the monto with its price
 * (editable) and the Fecha de pago with today, and previews the new Vencimiento with the same rule as
 * `register_payment`. On success invalidates `PAYMENT_QUERY_KEYS` and calls `onRegistered`.
 * Mount it with a `key` (or only while open) so every opening starts fresh.
 */
export function RegisterPaymentDialog({
  customer: fixedCustomer,
  onClose,
  onRegistered,
}: {
  customer?: PaymentCustomer;
  onClose: () => void;
  onRegistered?: (payment: { id: string; customerId: string; dueOn: string }) => void;
}) {
  const theme = useTheme();
  const fullScreen = useMediaQuery(theme.breakpoints.down('sm'));
  const qc = useQueryClient();
  const notify = useNotify();
  const today = todayIso();

  const [customer, setCustomer] = useState<PaymentCustomer | null>(fixedCustomer ?? null);
  const [planId, setPlanId] = useState<string | null>(fixedCustomer?.usual_plan_id ?? null);
  // null = the selected Modalidad's price (until the Administrador types another monto).
  const [amountText, setAmountText] = useState<string | null>(null);
  const [paidOn, setPaidOn] = useState(today);
  const [touched, setTouched] = useState(false);

  const plans = useQuery({ queryKey: ['plans'], queryFn: () => gqlRequest<PlansData>(PLANS_QUERY) });
  const customers = useQuery({
    queryKey: ['customers', 'payment-picker'],
    queryFn: () => gqlRequest<{ customer: PaymentCustomer[] }>(PAYMENT_CUSTOMERS_QUERY),
    enabled: !fixedCustomer,
  });
  const chain = useQuery({
    queryKey: ['payments', 'chain', customer?.id],
    queryFn: () => gqlRequest<{ payment: ChainPayment[] }>(PAYMENT_CHAIN_QUERY, { customerId: customer!.id }),
    enabled: Boolean(customer),
  });

  const plan = plans.data?.plan.find((p) => p.id === planId) ?? null;
  const amount = amountText ?? (plan ? amountInputText(plan.price) : '');
  const validation = validatePaymentForm({ customerId: customer?.id ?? null, planId, paidOn, amount }, today);
  const errors = touched ? (validation.errors ?? {}) : {};
  const preview =
    plan && chain.data && !validation.errors?.paidOn
      ? previewRegistration(chain.data.payment, { paid_on: paidOn, days: plan.days })
      : null;

  const chooseCustomer = (next: PaymentCustomer | null) => {
    setCustomer(next);
    setPlanId(next?.usual_plan_id ?? null);
    setAmountText(null);
  };

  const register = useMutation({
    mutationFn: (variables: NonNullable<typeof validation.values>) =>
      gqlRequest<{ register_payment: { id: string; due_on: string }[] }>(REGISTER_PAYMENT, { ...variables }),
    onSuccess: (data, variables) => {
      for (const queryKey of PAYMENT_QUERY_KEYS) qc.invalidateQueries({ queryKey });
      const created = data.register_payment[0]!;
      notify.success('Pago registrado');
      onRegistered?.({ id: created.id, customerId: variables.customer_id, dueOn: created.due_on });
      onClose();
    },
    onError: (error) =>
      notify.error(
        // register_payment raises 22023 with a Spanish message (Hasura: data-exception).
        error instanceof GraphQLRequestError && error.code === 'data-exception' ? error.message : 'No se pudo registrar el Pago',
      ),
  });

  const submit = () => {
    setTouched(true);
    if (validation.values) register.mutate(validation.values);
  };

  return (
    <Dialog open onClose={onClose} fullScreen={fullScreen} fullWidth maxWidth="sm">
      <DialogTitle>Registrar Pago{fixedCustomer ? ` · ${fixedCustomer.name}` : ''}</DialogTitle>
      <DialogContent>
        <Stack spacing={2} sx={{ pt: 1 }}>
          {!fixedCustomer && (
            <Autocomplete
              options={customers.data?.customer ?? []}
              loading={customers.isPending}
              value={customer}
              onChange={(_, value) => chooseCustomer(value)}
              getOptionLabel={(c) => (c.phone ? `${c.name} · ${formatPhone(c.phone)}` : c.name)}
              isOptionEqualToValue={(a, b) => a.id === b.id}
              noOptionsText="Ningún Cliente coincide"
              renderInput={(params) => (
                <TextField
                  {...params}
                  label="Cliente"
                  autoFocus
                  required
                  error={Boolean(errors.customerId)}
                  helperText={errors.customerId}
                />
              )}
            />
          )}
          <TextField
            select
            label="Modalidad"
            value={plan ? plan.id : ''}
            onChange={(e) => {
              setPlanId(e.target.value);
              setAmountText(null);
            }}
            required
            error={Boolean(errors.planId)}
            helperText={
              errors.planId ??
              (plans.data?.plan.length === 0 ? 'Primero cree una Modalidad en Modalidades' : plan ? formatDays(plan.days) : undefined)
            }
          >
            {(plans.data?.plan ?? []).map((p) => (
              <MenuItem key={p.id} value={p.id}>
                {p.name} · {formatColones(p.price)}
                {p.id === customer?.usual_plan_id ? ' (habitual)' : ''}
              </MenuItem>
            ))}
          </TextField>
          <TextField
            label="Monto"
            value={amount}
            onChange={(e) => setAmountText(e.target.value)}
            required
            error={Boolean(errors.amount)}
            helperText={errors.amount ?? 'Puede ajustarlo (descuento, promoción)'}
            slotProps={{
              input: { startAdornment: <InputAdornment position="start">₡</InputAdornment> },
              htmlInput: { inputMode: 'decimal', autoComplete: 'off' },
            }}
          />
          <TextField
            label="Fecha de pago"
            type="date"
            value={paidOn}
            onChange={(e) => setPaidOn(e.target.value)}
            required
            error={Boolean(errors.paidOn)}
            helperText={errors.paidOn}
            slotProps={{ inputLabel: { shrink: true }, htmlInput: { max: today } }}
          />
          {preview && (
            <Alert severity="info" icon={false}>
              Nuevo Vencimiento: <strong>{formatDate(preview.newDueOn)}</strong>
              {preview.recalculatesLater
                ? '. La Fecha de pago es anterior a otros Pagos del Cliente: sus Vencimientos se recalculan.'
                : ` (cuenta desde el ${formatDate(preview.starts_on)}).`}
            </Alert>
          )}
        </Stack>
      </DialogContent>
      <DialogActions>
        <Button onClick={onClose}>Cancelar</Button>
        <Button variant="contained" onClick={submit} disabled={register.isPending}>
          Registrar Pago
        </Button>
      </DialogActions>
    </Dialog>
  );
}
