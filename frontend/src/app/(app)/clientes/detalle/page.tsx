'use client';

import ArrowBackIcon from '@mui/icons-material/ArrowBack';
import DeleteIcon from '@mui/icons-material/Delete';
import EditIcon from '@mui/icons-material/Edit';
import KeyIcon from '@mui/icons-material/Key';
import WhatsAppIcon from '@mui/icons-material/WhatsApp';
import Button from '@mui/material/Button';
import Card from '@mui/material/Card';
import CardContent from '@mui/material/CardContent';
import IconButton from '@mui/material/IconButton';
import Stack from '@mui/material/Stack';
import Typography from '@mui/material/Typography';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { Suspense, useState, type ReactNode } from 'react';
import { useConfirm, useNotify } from '@/components/feedback/FeedbackProvider';
import { Loading } from '@/components/feedback/Loading';
import { PageHeader } from '@/components/layout/PageHeader';
import { PAYMENT_STATUS_FIELDS } from '@/graphql/payments';
import { ApiError, apiPost } from '@/lib/api';
import { formatDate } from '@/lib/dates';
import { GraphQLRequestError, gqlRequest } from '@/lib/graphql';
import type { PaymentStatusInfo } from '@/lib/payments';
import { formatPhone, whatsappUrl } from '@/lib/phone';
import { CustomerDialog } from '../CustomerDialog';
import { CustomerRoutines } from '../CustomerRoutines';
import { CUSTOMER_FIELDS, type Customer } from '../customers';
import { TemporaryPasswordDialog, type TemporaryPassword } from '../TemporaryPasswordDialog';
import { CustomerPayments } from './CustomerPayments';

const CUSTOMER_QUERY = `query Customer($id: uuid!) {
  customer_by_pk(id: $id) {
    ${CUSTOMER_FIELDS}
    usual_plan { id name }
    payment_status { ${PAYMENT_STATUS_FIELDS} }
  }
}`;

type CustomerDetailData = Customer & {
  usual_plan: { id: string; name: string } | null;
  payment_status: PaymentStatusInfo | null;
};

const DELETE_CUSTOMER = `mutation DeleteCustomer($id: uuid!) { delete_customer_by_pk(id: $id) { id } }`;

function Field({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div>
      <Typography variant="body2" color="text.secondary">
        {label}
      </Typography>
      <Typography component="div" sx={{ overflowWrap: 'anywhere', whiteSpace: 'pre-wrap' }}>
        {children}
      </Typography>
    </div>
  );
}

function CustomerDetail({ id }: { id: string }) {
  const router = useRouter();
  const qc = useQueryClient();
  const notify = useNotify();
  const confirm = useConfirm();
  const [editing, setEditing] = useState(false);
  const [credentials, setCredentials] = useState<TemporaryPassword | null>(null);
  const [waking, setWaking] = useState(false);

  const { data, isPending } = useQuery({
    queryKey: ['customer', id],
    queryFn: () => gqlRequest<{ customer_by_pk: CustomerDetailData | null }>(CUSTOMER_QUERY, { id }),
  });
  const customer = data?.customer_by_pk;

  const remove = useMutation({
    mutationFn: () => gqlRequest(DELETE_CUSTOMER, { id }),
    onSuccess: () => {
      notify.success('Cliente eliminado');
      qc.removeQueries({ queryKey: ['customer', id] });
      qc.invalidateQueries({ queryKey: ['customers'] });
      router.push('/clientes/');
    },
    onError: (e) =>
      notify.error(
        // Pagos reference the Cliente with ON DELETE RESTRICT (T05): only a Cliente without Pagos can be deleted.
        e instanceof GraphQLRequestError && e.code === 'constraint-violation'
          ? 'No se puede eliminar: el Cliente tiene Pagos'
          : 'No se pudo eliminar',
      ),
  });

  const resetAccess = useMutation({
    mutationFn: () =>
      apiPost<{ temporaryPassword: string }>(`/customers/${id}/reset-access`, {}, { onWaking: () => setWaking(true) }),
    onSuccess: ({ temporaryPassword }) => {
      qc.invalidateQueries({ queryKey: ['customer', id] });
      if (customer) setCredentials({ name: customer.name, phone: customer.phone, password: temporaryPassword });
    },
    onError: (e) => notify.error(e instanceof ApiError ? e.message : 'No se pudo restablecer el acceso'),
    onSettled: () => setWaking(false),
  });

  const onDelete = async () => {
    if (
      await confirm({
        title: '¿Eliminar el Cliente?',
        message: 'Solo se puede eliminar un Cliente sin Pagos (p. ej. registrado por error). No se puede deshacer.',
        confirmText: 'Eliminar',
        danger: true,
      })
    ) {
      remove.mutate();
    }
  };

  const onResetAccess = async () => {
    if (
      await confirm({
        title: '¿Restablecer el acceso?',
        message: 'Se generará una nueva Contraseña temporal y la actual dejará de funcionar.',
        confirmText: 'Restablecer',
      })
    ) {
      resetAccess.mutate();
    }
  };

  if (isPending) return <Loading />;
  if (!customer) {
    return (
      <>
        <PageHeader title="Cliente no encontrado" />
        <Button component={Link} href="/clientes/" startIcon={<ArrowBackIcon />}>
          Volver a Clientes
        </Button>
      </>
    );
  }

  return (
    <>
      <PageHeader
        title={customer.name}
        actions={
          <Stack direction="row" spacing={1}>
            <IconButton aria-label="Editar Cliente" onClick={() => setEditing(true)}>
              <EditIcon />
            </IconButton>
            <IconButton aria-label="Eliminar Cliente" color="error" onClick={onDelete} disabled={remove.isPending}>
              <DeleteIcon />
            </IconButton>
          </Stack>
        }
      />
      <Button component={Link} href="/clientes/" startIcon={<ArrowBackIcon />} sx={{ mb: 2, mt: -2 }}>
        Clientes
      </Button>

      <Card variant="outlined">
        <CardContent>
          <Stack spacing={1.5}>
            <Field label="Teléfono">
              <Stack direction="row" spacing={1} sx={{ alignItems: 'center' }}>
                <span>{formatPhone(customer.phone)}</span>
                <IconButton
                  size="small"
                  aria-label="Abrir WhatsApp"
                  href={whatsappUrl(customer.phone)}
                  target="_blank"
                  rel="noopener noreferrer"
                >
                  <WhatsAppIcon fontSize="small" />
                </IconButton>
              </Stack>
            </Field>
            <Field label="Modalidad habitual">{customer.usual_plan?.name ?? '—'}</Field>
            <Field label="Cédula">{customer.national_id ?? '—'}</Field>
            <Field label="Fecha de nacimiento">{customer.birth_date ? formatDate(customer.birth_date) : '—'}</Field>
            <Field label="Contacto de emergencia">
              {[customer.emergency_contact_name, customer.emergency_contact_phone && formatPhone(customer.emergency_contact_phone)]
                .filter(Boolean)
                .join(' · ') || '—'}
            </Field>
            {customer.notes && <Field label="Notas">{customer.notes}</Field>}
          </Stack>
        </CardContent>
      </Card>

      <CustomerPayments customer={customer} status={customer.payment_status} />

      <Typography variant="h6" component="h2" sx={{ mt: 3, mb: 1.5 }}>
        Acceso
      </Typography>
      <Card variant="outlined">
        <CardContent>
          <Typography color="text.secondary" sx={{ mb: 1.5 }}>
            {customer.must_change_password
              ? 'Tiene una Contraseña temporal: deberá cambiarla al entrar.'
              : 'Ya eligió su propia contraseña.'}
          </Typography>
          <Button variant="outlined" startIcon={<KeyIcon />} onClick={onResetAccess} disabled={resetAccess.isPending}>
            {waking ? 'Despertando el servidor…' : 'Restablecer acceso'}
          </Button>
        </CardContent>
      </Card>

      <CustomerRoutines customerId={customer.id} />

      {editing && <CustomerDialog key={customer.id} customer={customer} onClose={() => setEditing(false)} />}
      {credentials && (
        <TemporaryPasswordDialog title="Acceso restablecido" credentials={credentials} onClose={() => setCredentials(null)} />
      )}
    </>
  );
}

function CustomerDetailRoute() {
  const id = useSearchParams().get('id');
  if (!id) return <PageHeader title="Cliente no encontrado" />;
  return <CustomerDetail id={id} />;
}

export default function CustomerDetailPage() {
  return (
    <Suspense fallback={<Loading />}>
      <CustomerDetailRoute />
    </Suspense>
  );
}
