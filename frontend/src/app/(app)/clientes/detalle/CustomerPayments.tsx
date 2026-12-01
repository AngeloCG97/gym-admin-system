'use client';

import AddIcon from '@mui/icons-material/Add';
import DeleteIcon from '@mui/icons-material/Delete';
import Alert from '@mui/material/Alert';
import Button from '@mui/material/Button';
import Card from '@mui/material/Card';
import CardContent from '@mui/material/CardContent';
import IconButton from '@mui/material/IconButton';
import List from '@mui/material/List';
import ListItem from '@mui/material/ListItem';
import ListItemText from '@mui/material/ListItemText';
import Paper from '@mui/material/Paper';
import Stack from '@mui/material/Stack';
import Typography from '@mui/material/Typography';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { useConfirm, useNotify } from '@/components/feedback/FeedbackProvider';
import { Loading } from '@/components/feedback/Loading';
import { PaymentStatusChip } from '@/components/payments/PaymentStatusChip';
import { RegisterPaymentDialog } from '@/components/payments/RegisterPaymentDialog';
import { CUSTOMER_PAYMENTS_QUERY, PAYMENT_QUERY_KEYS, REMOVE_PAYMENT, type PaymentCustomer, type PaymentRow } from '@/graphql/payments';
import { formatDate } from '@/lib/dates';
import { GraphQLRequestError, gqlRequest } from '@/lib/graphql';
import { formatColones } from '@/lib/money';
import type { PaymentStatusInfo } from '@/lib/payments';

/** Estado de pago, "Registrar Pago" and the history of Pagos (with "Eliminar") in the Cliente's detail. */
export function CustomerPayments({
  customer,
  status,
}: {
  customer: PaymentCustomer;
  status: PaymentStatusInfo | null;
}) {
  const qc = useQueryClient();
  const notify = useNotify();
  const confirm = useConfirm();
  const [registering, setRegistering] = useState(false);

  const { data, isPending, isError } = useQuery({
    queryKey: ['payments', 'customer', customer.id],
    queryFn: () => gqlRequest<{ payment: PaymentRow[] }>(CUSTOMER_PAYMENTS_QUERY, { customerId: customer.id }),
  });

  const remove = useMutation({
    mutationFn: (id: string) => gqlRequest(REMOVE_PAYMENT, { id }),
    onSuccess: () => {
      notify.success('Pago eliminado');
      for (const queryKey of PAYMENT_QUERY_KEYS) qc.invalidateQueries({ queryKey });
    },
    onError: (error) =>
      notify.error(error instanceof GraphQLRequestError && error.code === 'data-exception' ? error.message : 'No se pudo eliminar el Pago'),
  });

  const askRemove = async (payment: PaymentRow) => {
    const ok = await confirm({
      title: '¿Eliminar el Pago?',
      message: `${payment.plan.name} del ${formatDate(payment.paid_on)} por ${formatColones(payment.amount)}. El Vencimiento se recalcula con los Pagos que quedan. No se puede deshacer.`,
      confirmText: 'Eliminar',
      danger: true,
    });
    if (ok) remove.mutate(payment.id);
  };

  return (
    <>
      <Stack direction="row" spacing={1} sx={{ mt: 3, mb: 1.5, alignItems: 'center', flexWrap: 'wrap', rowGap: 1 }}>
        <Typography variant="h6" component="h2" sx={{ flexGrow: 1 }}>
          Pagos
        </Typography>
        <Button variant="contained" startIcon={<AddIcon />} onClick={() => setRegistering(true)}>
          Registrar Pago
        </Button>
      </Stack>

      <Card variant="outlined" sx={{ mb: 1.5 }}>
        <CardContent>
          <Stack direction="row" spacing={1.5} sx={{ alignItems: 'center', flexWrap: 'wrap', rowGap: 1 }}>
            <PaymentStatusChip status={status} size="medium" />
            <Typography color="text.secondary">
              {status?.due_on ? `Vencimiento: ${formatDate(status.due_on)}` : 'Aún no tiene Pagos registrados.'}
            </Typography>
          </Stack>
        </CardContent>
      </Card>

      {isPending ? (
        <Loading />
      ) : isError ? (
        <Alert severity="error">No se pudieron cargar los Pagos.</Alert>
      ) : data.payment.length > 0 ? (
        <Paper variant="outlined">
          <List disablePadding>
            {data.payment.map((p, index) => (
              <ListItem
                key={p.id}
                divider={index < data.payment.length - 1}
                secondaryAction={
                  <IconButton
                    edge="end"
                    aria-label={`Eliminar el Pago del ${formatDate(p.paid_on)}`}
                    color="error"
                    onClick={() => askRemove(p)}
                    disabled={remove.isPending}
                  >
                    <DeleteIcon />
                  </IconButton>
                }
              >
                <ListItemText
                  primary={`${formatDate(p.paid_on)} · ${p.plan.name} · ${formatColones(p.amount)}`}
                  secondary={`Cubre del ${formatDate(p.starts_on)} · vence el ${formatDate(p.due_on)}`}
                  slotProps={{ primary: { sx: { overflowWrap: 'anywhere' } } }}
                />
              </ListItem>
            ))}
          </List>
        </Paper>
      ) : null}

      {registering && <RegisterPaymentDialog customer={customer} onClose={() => setRegistering(false)} />}
    </>
  );
}
