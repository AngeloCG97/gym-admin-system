'use client';

import AddIcon from '@mui/icons-material/Add';
import Button from '@mui/material/Button';
import Box from '@mui/material/Box';
import Card from '@mui/material/Card';
import CardActionArea from '@mui/material/CardActionArea';
import CardContent from '@mui/material/CardContent';
import MenuItem from '@mui/material/MenuItem';
import Stack from '@mui/material/Stack';
import TextField from '@mui/material/TextField';
import Typography from '@mui/material/Typography';
import { useQuery } from '@tanstack/react-query';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { Suspense, useState } from 'react';
import { Loading } from '@/components/feedback/Loading';
import { PageHeader } from '@/components/layout/PageHeader';
import { PaymentStatusChip } from '@/components/payments/PaymentStatusChip';
import { PAYMENT_STATUS_FIELDS } from '@/graphql/payments';
import { gqlRequest } from '@/lib/graphql';
import { PAYMENT_STATUSES, paymentStatusFromSlug, type PaymentStatus, type PaymentStatusInfo } from '@/lib/payments';
import { formatPhone } from '@/lib/phone';
import { CustomerDialog } from './CustomerDialog';
import { CUSTOMER_FIELDS, customerWhere, type Customer } from './customers';
import { TemporaryPasswordDialog, type TemporaryPassword } from './TemporaryPasswordDialog';

const CUSTOMERS_QUERY = `query Customers($where: customer_bool_exp!) {
  customer(where: $where, order_by: [{ name: asc }]) { ${CUSTOMER_FIELDS} payment_status { ${PAYMENT_STATUS_FIELDS} } }
}`;

type CustomerRow = Customer & { payment_status: PaymentStatusInfo | null };

/** `/clientes/?estado=vencido` opens the list filtered by Estado de pago (slugs in `PAYMENT_STATUSES`). */
export default function CustomersPage() {
  return (
    <Suspense fallback={<Loading />}>
      <CustomersList />
    </Suspense>
  );
}

function CustomersList() {
  const router = useRouter();
  const initialStatus = paymentStatusFromSlug(useSearchParams().get('estado'));
  const [creating, setCreating] = useState(false);
  const [created, setCreated] = useState<(TemporaryPassword & { id: string }) | null>(null);
  const [search, setSearch] = useState('');
  const [status, setStatus] = useState<PaymentStatus | null>(initialStatus);
  const where = customerWhere(search, status);
  const { data, isPending } = useQuery({
    queryKey: ['customers', where],
    queryFn: () => gqlRequest<{ customer: CustomerRow[] }>(CUSTOMERS_QUERY, { where }),
    placeholderData: (previous) => previous,
  });

  return (
    <>
      <PageHeader
        title="Clientes"
        actions={
          <Button variant="contained" startIcon={<AddIcon />} onClick={() => setCreating(true)}>
            Nuevo Cliente
          </Button>
        }
      />
      <Stack direction={{ xs: 'column', sm: 'row' }} spacing={1.5} sx={{ mb: 2 }}>
        <TextField
          label="Buscar por nombre, teléfono o cédula"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          fullWidth
          size="small"
          type="search"
        />
        <TextField
          select
          label="Estado de pago"
          value={status ?? ''}
          onChange={(e) => setStatus((e.target.value || null) as PaymentStatus | null)}
          size="small"
          sx={{ minWidth: { sm: 200 } }}
        >
          <MenuItem value="">Todos</MenuItem>
          {PAYMENT_STATUSES.map((s) => (
            <MenuItem key={s.value} value={s.value}>
              {s.label}
            </MenuItem>
          ))}
        </TextField>
      </Stack>
      {isPending ? (
        <Loading />
      ) : data?.customer.length === 0 ? (
        <Typography color="text.secondary">
          {search.trim() || status
            ? 'Ningún Cliente coincide con la búsqueda.'
            : 'Aún no hay Clientes. Registra el primero con «Nuevo Cliente».'}
        </Typography>
      ) : (
        <Stack spacing={1.5}>
          {data?.customer.map((c) => (
            <Card key={c.id} variant="outlined">
              <CardActionArea component={Link} href={`/clientes/detalle/?id=${c.id}`}>
                <CardContent sx={{ display: 'flex', alignItems: 'center', gap: 1.5 }}>
                  <Box sx={{ flexGrow: 1, minWidth: 0 }}>
                    <Typography sx={{ fontWeight: 600, overflowWrap: 'anywhere' }}>{c.name}</Typography>
                    <Typography variant="body2" color="text.secondary">
                      {[formatPhone(c.phone), c.national_id && `Cédula ${c.national_id}`].filter(Boolean).join(' · ')}
                    </Typography>
                  </Box>
                  <PaymentStatusChip status={c.payment_status} />
                </CardContent>
              </CardActionArea>
            </Card>
          ))}
        </Stack>
      )}
      {creating && <CustomerDialog onClose={() => setCreating(false)} onCreated={setCreated} />}
      {created && (
        <TemporaryPasswordDialog
          title="Cliente creado"
          credentials={created}
          onClose={() => {
            setCreated(null);
            router.push(`/clientes/detalle/?id=${created.id}`);
          }}
        />
      )}
    </>
  );
}
