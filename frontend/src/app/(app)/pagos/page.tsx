'use client';

import AddIcon from '@mui/icons-material/Add';
import Alert from '@mui/material/Alert';
import Button from '@mui/material/Button';
import Card from '@mui/material/Card';
import CardActionArea from '@mui/material/CardActionArea';
import CardContent from '@mui/material/CardContent';
import Stack from '@mui/material/Stack';
import Typography from '@mui/material/Typography';
import { useQuery } from '@tanstack/react-query';
import Link from 'next/link';
import { useState } from 'react';
import { Loading } from '@/components/feedback/Loading';
import { PageHeader } from '@/components/layout/PageHeader';
import { RegisterPaymentDialog } from '@/components/payments/RegisterPaymentDialog';
import { RECENT_PAYMENTS_QUERY, type RecentPaymentRow } from '@/graphql/payments';
import { formatDate } from '@/lib/dates';
import { gqlRequest } from '@/lib/graphql';
import { formatColones } from '@/lib/money';

/** How many recent Pagos the page lists (the whole history of a Cliente is in their detail). */
const RECENT_LIMIT = 50;

export default function PaymentsPage() {
  const [registering, setRegistering] = useState(false);
  const { data, isPending, isError } = useQuery({
    queryKey: ['payments', 'recent'],
    queryFn: () => gqlRequest<{ payment: RecentPaymentRow[] }>(RECENT_PAYMENTS_QUERY, { limit: RECENT_LIMIT }),
  });

  return (
    <>
      <PageHeader
        title="Pagos"
        actions={
          <Button variant="contained" startIcon={<AddIcon />} onClick={() => setRegistering(true)}>
            Registrar Pago
          </Button>
        }
      />
      <Typography color="text.secondary" sx={{ mb: 2, mt: -1 }}>
        Pagos recientes, por Fecha de pago. Para eliminar un Pago, ábralo desde la ficha del Cliente.
      </Typography>

      {isPending ? (
        <Loading />
      ) : isError ? (
        <Alert severity="error">No se pudieron cargar los Pagos.</Alert>
      ) : data.payment.length === 0 ? (
        <Typography color="text.secondary">Aún no hay Pagos. Registre el primero con «Registrar Pago».</Typography>
      ) : (
        <Stack spacing={1.5}>
          {data.payment.map((p) => (
            <Card key={p.id} variant="outlined">
              <CardActionArea component={Link} href={`/clientes/detalle/?id=${p.customer.id}`}>
                <CardContent sx={{ display: 'flex', alignItems: 'center', gap: 1.5 }}>
                  <Stack sx={{ flexGrow: 1, minWidth: 0 }}>
                    <Typography sx={{ fontWeight: 600, overflowWrap: 'anywhere' }}>{p.customer.name}</Typography>
                    <Typography variant="body2" color="text.secondary" sx={{ overflowWrap: 'anywhere' }}>
                      {formatDate(p.paid_on)} · {p.plan.name}
                    </Typography>
                  </Stack>
                  <Typography sx={{ fontWeight: 600, whiteSpace: 'nowrap' }}>{formatColones(p.amount)}</Typography>
                </CardContent>
              </CardActionArea>
            </Card>
          ))}
        </Stack>
      )}

      {registering && <RegisterPaymentDialog onClose={() => setRegistering(false)} />}
    </>
  );
}
