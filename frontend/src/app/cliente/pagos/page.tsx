'use client';

import Alert from '@mui/material/Alert';
import List from '@mui/material/List';
import ListItem from '@mui/material/ListItem';
import ListItemText from '@mui/material/ListItemText';
import Paper from '@mui/material/Paper';
import Typography from '@mui/material/Typography';
import { useQuery } from '@tanstack/react-query';
import { Loading } from '@/components/feedback/Loading';
import { PageHeader } from '@/components/layout/PageHeader';
import { CUSTOMER_PAYMENTS_QUERY } from '@/graphql/customer-app';
import { formatDate } from '@/lib/dates';
import { gqlRequest } from '@/lib/graphql';
import { formatColones } from '@/lib/money';
import { paymentCoverageText, type CustomerPaymentsData } from '../cliente';

/** Mis Pagos: the Cliente's Pagos, newest first (Fecha de pago, Modalidad, monto and until when it covers). */
export default function CustomerPaymentsPage() {
  const { data, isPending, isError } = useQuery({
    queryKey: ['customer-payments'],
    queryFn: () => gqlRequest<CustomerPaymentsData>(CUSTOMER_PAYMENTS_QUERY),
  });

  return (
    <>
      <PageHeader title="Mis Pagos" />
      {isPending ? (
        <Loading />
      ) : isError ? (
        <Alert severity="error">No se pudieron cargar tus Pagos. Revisa tu conexión e intenta de nuevo.</Alert>
      ) : data.payment.length === 0 ? (
        <Typography color="text.secondary">Aún no tienes pagos registrados.</Typography>
      ) : (
        <Paper variant="outlined">
          <List disablePadding>
            {data.payment.map((p, index) => (
              <ListItem key={p.id} divider={index < data.payment.length - 1} sx={{ alignItems: 'flex-start', gap: 2 }}>
                <ListItemText
                  primary={p.plan.name}
                  secondary={
                    <>
                      <span style={{ display: 'block' }}>Pagado el {formatDate(p.paid_on)}</span>
                      <span style={{ display: 'block' }}>{paymentCoverageText(p)}</span>
                    </>
                  }
                />
                <Typography sx={{ fontWeight: 600, whiteSpace: 'nowrap', pt: 0.75 }}>{formatColones(p.amount)}</Typography>
              </ListItem>
            ))}
          </List>
        </Paper>
      )}
    </>
  );
}
