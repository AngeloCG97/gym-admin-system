'use client';

import ChevronRightIcon from '@mui/icons-material/ChevronRight';
import FitnessCenterIcon from '@mui/icons-material/FitnessCenter';
import Alert from '@mui/material/Alert';
import Box from '@mui/material/Box';
import Card from '@mui/material/Card';
import CardActionArea from '@mui/material/CardActionArea';
import CardContent from '@mui/material/CardContent';
import Stack from '@mui/material/Stack';
import Typography from '@mui/material/Typography';
import { useQuery } from '@tanstack/react-query';
import { EnableNotifications } from '@/components/notifications/EnableNotifications';
import Link from 'next/link';
import { Loading } from '@/components/feedback/Loading';
import { PageHeader } from '@/components/layout/PageHeader';
import { CUSTOMER_HOME_QUERY } from '@/graphql/customer-app';
import { groupSlotsByDay } from '@/graphql/opening-hours';
import { todayIso } from '@/lib/dates';
import { gqlRequest } from '@/lib/graphql';
import { formatColones } from '@/lib/money';
import { ClassList } from './ClassList';
import { dayHoursText, paymentStatusCard, type CustomerHomeData } from './cliente';

/** Inicio of the Cliente: Estado de pago, Modalidad habitual, Hoy en el Gimnasio and Mi Rutina. */
export default function CustomerHomePage() {
  const today = todayIso();
  const { data, isPending, isError } = useQuery({
    queryKey: ['customer-home', today],
    queryFn: () => gqlRequest<CustomerHomeData>(CUSTOMER_HOME_QUERY, { today }),
  });

  if (isPending) return <Loading />;
  if (isError) return <Alert severity="error">No se pudo cargar el Inicio. Revisa tu conexión e intenta de nuevo.</Alert>;

  const customer = data.customer[0];
  const firstName = customer?.name.trim().split(/\s+/)[0];
  const activeRoutine = data.routine[0] ?? null;

  return (
    <Stack spacing={3}>
      <PageHeader title={firstName ? `Hola, ${firstName}` : 'Inicio'} />
      {/* Phones: Mi Rutina first (it is what the Cliente opens the app for); larger screens: at the end. */}
      <Box sx={{ display: { xs: 'block', md: 'none' } }}>
        <RoutineCard name={activeRoutine?.name ?? null} />
      </Box>
      <PaymentStatusSection data={data} today={today} />
      <EnableNotifications />
      <TodaySection data={data} />
      <Box sx={{ display: { xs: 'none', md: 'block' } }}>
        <RoutineCard name={activeRoutine?.name ?? null} />
      </Box>
    </Stack>
  );
}

function RoutineCard({ name }: { name: string | null }) {
  return (
    <Card variant="outlined">
      <CardActionArea component={Link} href="/cliente/rutina/">
        <CardContent sx={{ display: 'flex', alignItems: 'center', gap: 2 }}>
          <FitnessCenterIcon color="primary" />
          <Box sx={{ flexGrow: 1, minWidth: 0 }}>
            <Typography variant="h6" component="h2">
              Mi Rutina
            </Typography>
            <Typography variant="body2" color="text.secondary" noWrap>
              {name ?? 'Todavía no tienes una Rutina asignada'}
            </Typography>
          </Box>
          <ChevronRightIcon color="action" />
        </CardContent>
      </CardActionArea>
    </Card>
  );
}

function PaymentStatusSection({ data, today }: { data: CustomerHomeData; today: string }) {
  const customer = data.customer[0];
  const card = paymentStatusCard(customer?.payment_status, today);
  const accent = card.color === 'default' ? 'text.secondary' : `${card.color}.main`;
  const plan = customer?.usual_plan;

  return (
    <Card variant="outlined" sx={{ borderColor: accent, borderWidth: 2 }} component="section" aria-label="Estado de pago">
      <CardContent>
        <Typography variant="overline" color="text.secondary">
          Estado de pago
        </Typography>
        <Typography variant="h4" component="p" sx={{ color: accent, fontWeight: 700, fontSize: { xs: '1.75rem', sm: '2.1rem' } }}>
          {card.headline}
        </Typography>
        {card.detail && <Typography sx={{ mt: 0.5 }}>{card.detail}</Typography>}
        {plan && (
          <Typography variant="body2" color="text.secondary" sx={{ mt: 2 }}>
            Modalidad habitual: {plan.name} · {formatColones(plan.price)}
          </Typography>
        )}
      </CardContent>
    </Card>
  );
}

function TodaySection({ data }: { data: CustomerHomeData }) {
  const [hours] = groupSlotsByDay(data.opening_hours_on);
  const classes = data.class_occurrences;

  return (
    <Box component="section">
      <Typography variant="h6" component="h2" sx={{ mb: 1 }}>
        Hoy en el Gimnasio
      </Typography>
      <Card variant="outlined" sx={{ mb: 1.5 }}>
        <CardContent>
          {hours ? (
            <>
              {hours.specialDayName && (
                <Typography variant="body2" color="warning.main" sx={{ fontWeight: 600 }}>
                  Horario especial: {hours.specialDayName}
                </Typography>
              )}
              <Typography variant="h6" component="p">
                {hours.isClosed ? 'Hoy el Gimnasio está cerrado' : dayHoursText(hours)}
              </Typography>
            </>
          ) : (
            <Typography color="text.secondary">No hay horario para hoy.</Typography>
          )}
        </CardContent>
      </Card>
      <Typography variant="subtitle2" color="text.secondary" sx={{ mb: 0.5 }}>
        Clases de hoy
      </Typography>
      {classes.length === 0 ? (
        <Typography variant="body2" color="text.secondary">
          No hay Clases hoy.
        </Typography>
      ) : (
        <ClassList occurrences={classes} />
      )}
    </Box>
  );
}
