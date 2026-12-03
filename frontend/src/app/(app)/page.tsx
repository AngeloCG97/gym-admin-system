'use client';

import WarningAmberIcon from '@mui/icons-material/WarningAmber';
import Box from '@mui/material/Box';
import Button from '@mui/material/Button';
import Card from '@mui/material/Card';
import CardActionArea from '@mui/material/CardActionArea';
import CardContent from '@mui/material/CardContent';
import Chip from '@mui/material/Chip';
import Divider from '@mui/material/Divider';
import Link from '@mui/material/Link';
import Stack from '@mui/material/Stack';
import Typography from '@mui/material/Typography';
import { useQuery } from '@tanstack/react-query';
import NextLink from 'next/link';
import { useState, type ReactNode } from 'react';
import { Loading } from '@/components/feedback/Loading';
import { PageHeader } from '@/components/layout/PageHeader';
import { PaymentStatusChip } from '@/components/payments/PaymentStatusChip';
import { RegisterPaymentDialog } from '@/components/payments/RegisterPaymentDialog';
import {
  CLASS_OCCURRENCES,
  cancellationText,
  type ClassOccurrence,
  type ClassOccurrencesData,
} from '@/graphql/class-occurrences';
import { OPENING_HOURS_BETWEEN, groupSlotsByDay, type OpeningHoursBetweenData } from '@/graphql/opening-hours';
import type { PaymentCustomer } from '@/graphql/payments';
import { formatDate, todayIso } from '@/lib/dates';
import { gqlRequest } from '@/lib/graphql';
import { formatTimeRange, isoWeekday, weekdayName } from '@/lib/hours';
import {
  DASHBOARD_QUERY,
  DASHBOARD_QUERY_KEY,
  DASHBOARD_VARIABLES,
  RECENT_OVERDUE_DAYS,
  UPCOMING_DAYS,
  customersByStatusHref,
  moreOverdueText,
  statusFigures,
  todayHoursText,
  type DashboardData,
  type DueRow,
} from './dashboard';

/** Panel del Administrador: Estado de pago, Próximos Vencimientos, Vencidos recientes and Hoy en el Gimnasio. */
export default function HomePage() {
  const [paying, setPaying] = useState<PaymentCustomer | null>(null);
  const { data, isPending } = useQuery({
    queryKey: DASHBOARD_QUERY_KEY,
    queryFn: () => gqlRequest<DashboardData>(DASHBOARD_QUERY, DASHBOARD_VARIABLES),
  });

  return (
    <>
      <PageHeader title="Inicio" />
      {isPending || !data ? (
        <Loading />
      ) : (
        <Stack spacing={4}>
          <StatusFigures data={data} />
          <Section title="Próximos Vencimientos" subtitle={`Vencen en los próximos ${UPCOMING_DAYS} días`}>
            <DueList rows={data.upcoming} empty={`Nadie vence en los próximos ${UPCOMING_DAYS} días.`} onPay={setPaying} />
          </Section>
          <Section
            title="Vencidos recientes"
            subtitle={`Vencidos hace ${RECENT_OVERDUE_DAYS} días o menos`}
            action={
              <Button component={NextLink} href={customersByStatusHref('overdue')} size="small">
                Ver todos
              </Button>
            }
          >
            <DueList
              rows={data.recent_overdue}
              empty={`Nadie venció en los últimos ${RECENT_OVERDUE_DAYS} días.`}
              onPay={setPaying}
            />
            <MoreText text={moreOverdueText(data.recent_overdue_count.aggregate.count, data.recent_overdue.length)} />
          </Section>
        </Stack>
      )}
      <Box sx={{ mt: 4 }}>
        <TodayAtTheGym />
      </Box>
      {paying && <RegisterPaymentDialog customer={paying} onClose={() => setPaying(null)} />}
    </>
  );
}

function MoreText({ text }: { text: string | null }) {
  if (!text) return null;
  return (
    <Typography variant="body2" color="text.secondary" sx={{ mt: 1 }}>
      {text}
    </Typography>
  );
}

function Section({
  title,
  subtitle,
  action,
  children,
}: {
  title: string;
  subtitle?: string;
  action?: ReactNode;
  children: ReactNode;
}) {
  return (
    <section>
      <Box sx={{ display: 'flex', alignItems: 'center', gap: 1, mb: 1.5 }}>
        <Box sx={{ flexGrow: 1, minWidth: 0 }}>
          <Typography variant="h6" component="h2">
            {title}
          </Typography>
          {subtitle && (
            <Typography variant="body2" color="text.secondary">
              {subtitle}
            </Typography>
          )}
        </Box>
        {action}
      </Box>
      {children}
    </section>
  );
}

/** Al día · Por vencer · Vencidos · Sin pagos, each one opens the filtered Clientes list. */
function StatusFigures({ data }: { data: DashboardData }) {
  const color = { up_to_date: 'success.main', due_soon: 'warning.main', overdue: 'error.main', no_payments: 'text.secondary' };
  return (
    <Box
      component="nav"
      aria-label="Clientes por Estado de pago"
      sx={{ display: 'grid', gridTemplateColumns: { xs: 'repeat(2, 1fr)', sm: 'repeat(4, 1fr)' }, gap: 1.5 }}
    >
      {statusFigures(data).map((figure) => (
        <Card key={figure.status} variant="outlined">
          <CardActionArea component={NextLink} href={figure.href} sx={{ height: '100%' }}>
            <CardContent>
              <Typography variant="h4" component="p" sx={{ fontWeight: 700, color: color[figure.status] }}>
                {figure.count}
              </Typography>
              <Typography variant="body2" color="text.secondary">
                {figure.label}
              </Typography>
            </CardContent>
          </CardActionArea>
        </Card>
      ))}
    </Box>
  );
}

function DueList({ rows, empty, onPay }: { rows: DueRow[]; empty: string; onPay: (customer: PaymentCustomer) => void }) {
  if (rows.length === 0) return <Typography color="text.secondary">{empty}</Typography>;
  return (
    <Stack spacing={1.5}>
      {rows.map((row) => (
        <Card key={row.customer_id} variant="outlined">
          <CardContent sx={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 1.5, '&:last-child': { pb: 2 } }}>
            <Box sx={{ flex: '1 1 180px', minWidth: 0 }}>
              <Link
                component={NextLink}
                href={`/clientes/detalle/?id=${row.customer_id}`}
                color="inherit"
                underline="hover"
                sx={{ fontWeight: 600, overflowWrap: 'anywhere' }}
              >
                {row.customer.name}
              </Link>
              <Typography variant="body2" color="text.secondary">
                Vencimiento: {formatDate(row.due_on)}
              </Typography>
            </Box>
            <PaymentStatusChip status={row} />
            <Button variant="outlined" size="small" onClick={() => onPay(row.customer)}>
              Registrar Pago
            </Button>
          </CardContent>
        </Card>
      ))}
    </Stack>
  );
}

/** Horario de hoy (or its Horario especial, or Cerrado) and the Clases de hoy, cancelled ones struck through. */
function TodayAtTheGym() {
  const today = todayIso();
  // Keys shared with /horarios/ and /clases/, so their changes refresh the panel.
  const hours = useQuery({
    queryKey: ['opening-hours-between', today, today],
    queryFn: () => gqlRequest<OpeningHoursBetweenData>(OPENING_HOURS_BETWEEN, { from: today, to: today }),
  });
  const classes = useQuery({
    queryKey: ['class-occurrences', today, today],
    queryFn: () => gqlRequest<ClassOccurrencesData>(CLASS_OCCURRENCES, { from: today, to: today }),
  });
  const day = hours.data ? groupSlotsByDay(hours.data.opening_hours_between)[0] : undefined;

  return (
    <Section title="Hoy en el Gimnasio" subtitle={`${weekdayName(isoWeekday(today))} ${formatDate(today)}`}>
      <Card variant="outlined">
        <CardContent sx={{ '&:last-child': { pb: 2 } }}>
          {hours.isPending ? (
            <Loading />
          ) : (
            <Stack spacing={0.5}>
              <Typography variant="overline" color="text.secondary">
                Horario
              </Typography>
              <Typography sx={{ fontWeight: 600 }}>{todayHoursText(day)}</Typography>
              {day?.specialDayName && (
                <Box>
                  <Chip size="small" color="info" variant="outlined" label={`Horario especial: ${day.specialDayName}`} />
                </Box>
              )}
            </Stack>
          )}
          <Divider sx={{ my: 2 }} />
          <Typography variant="overline" color="text.secondary">
            Clases de hoy
          </Typography>
          {classes.isPending ? (
            <Loading />
          ) : (classes.data?.class_occurrences.length ?? 0) === 0 ? (
            <Typography color="text.secondary">No hay Clases hoy.</Typography>
          ) : (
            <Stack spacing={1} sx={{ mt: 0.5 }}>
              {classes.data!.class_occurrences.map((o) => (
                <TodayClass key={o.class_schedule_id} occurrence={o} />
              ))}
            </Stack>
          )}
        </CardContent>
      </Card>
    </Section>
  );
}

function TodayClass({ occurrence: o }: { occurrence: ClassOccurrence }) {
  const cancelled = cancellationText(o);
  return (
    <Box>
      <Typography
        sx={cancelled ? { textDecoration: 'line-through', color: 'text.secondary' } : undefined}
        component="p"
      >
        <Box component="span" sx={{ fontWeight: 600 }}>
          {formatTimeRange(o.starts_at, o.ends_at)}
        </Box>{' '}
        · {o.name}
        {o.instructor ? ` · ${o.instructor}` : ''}
      </Typography>
      {cancelled && (
        <Typography variant="body2" color="error.main">
          {cancelled}
        </Typography>
      )}
      {!cancelled && o.outside_opening_hours && (
        <Typography variant="body2" color="warning.main" sx={{ display: 'flex', alignItems: 'center', gap: 0.5 }}>
          <WarningAmberIcon fontSize="inherit" /> Fuera del Horario de atención
        </Typography>
      )}
    </Box>
  );
}
