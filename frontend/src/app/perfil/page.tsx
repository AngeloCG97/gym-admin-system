'use client';

import LocationOnIcon from '@mui/icons-material/LocationOn';
import WhatsAppIcon from '@mui/icons-material/WhatsApp';
import Alert from '@mui/material/Alert';
import AlertTitle from '@mui/material/AlertTitle';
import Box from '@mui/material/Box';
import Button from '@mui/material/Button';
import Container from '@mui/material/Container';
import LinearProgress from '@mui/material/LinearProgress';
import List from '@mui/material/List';
import ListItem from '@mui/material/ListItem';
import ListItemText from '@mui/material/ListItemText';
import Paper from '@mui/material/Paper';
import Stack from '@mui/material/Stack';
import Typography from '@mui/material/Typography';
import { useQuery } from '@tanstack/react-query';
import NextLink from 'next/link';
import { useState, type ReactNode } from 'react';
import { Loading } from '@/components/feedback/Loading';
import { Logo } from '@/components/layout/Logo';
import { groupOccurrencesByDay } from '@/graphql/class-occurrences';
import { groupSlotsByDay } from '@/graphql/opening-hours';
import { todayIso } from '@/lib/dates';
import { fetchGymProfile, planDaysText, type GymProfile } from '@/lib/gym-profile';
import { formatColones } from '@/lib/money';
import { formatPhone, whatsappUrl } from '@/lib/phone';
import { ClassList } from '../cliente/ClassList';
import { dayHeading, dayHoursText, scheduleWindow, splitScheduleDays } from '../cliente/cliente';

/**
 * Public profile of the Gimnasio (no session): contact, Precios (Modalidades), Horario de atención, Clases of the
 * week and upcoming Horarios especiales. The Administrador shares its link from "Compartir".
 */
export default function GymProfilePage() {
  const [waking, setWaking] = useState(false);
  const { data, isPending, isError, refetch } = useQuery({
    queryKey: ['gym-profile'],
    queryFn: () => fetchGymProfile({ onWaking: () => setWaking(true) }),
    retry: false,
  });

  return (
    <Container maxWidth="sm" sx={{ py: { xs: 3, sm: 5 } }}>
      <Stack spacing={1} sx={{ alignItems: 'center', textAlign: 'center', mb: 4 }}>
        <Logo height={64} />
        <Typography variant="h4" component="h1" sx={{ fontWeight: 700 }}>
          Xtreme Center
        </Typography>
        <Typography color="text.secondary">Gimnasio en Cairo, Siquirres</Typography>
      </Stack>

      {isPending ? (
        waking ? (
          <Alert severity="info" icon={false} role="status">
            <AlertTitle>Cargando la información…</AlertTitle>
            El servidor se está despertando; puede tardar hasta un minuto.
            <LinearProgress sx={{ mt: 1.5 }} />
          </Alert>
        ) : (
          <Loading />
        )
      ) : isError ? (
        <Alert
          severity="error"
          action={
            <Button color="inherit" size="small" onClick={() => refetch()}>
              Reintentar
            </Button>
          }
        >
          No se pudo cargar la información del Gimnasio. Revisa tu conexión e intenta de nuevo.
        </Alert>
      ) : (
        <ProfileContent profile={data} />
      )}

      <Typography variant="body2" color="text.secondary" align="center" sx={{ mt: 5 }}>
        ¿Ya eres cliente?{' '}
        <Box component={NextLink} href="/login/" sx={{ color: 'primary.main' }}>
          Inicia sesión
        </Box>
      </Typography>
    </Container>
  );
}

function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <Box component="section">
      <Typography variant="h6" component="h2" sx={{ mb: 1 }}>
        {title}
      </Typography>
      {children}
    </Box>
  );
}

function ProfileContent({ profile }: { profile: GymProfile }) {
  const today = todayIso();
  const { weekTo } = scheduleWindow(today);
  const { week, specialDays } = splitScheduleDays(groupSlotsByDay(profile.openingHours), weekTo);
  const classDays = groupOccurrencesByDay(profile.classes);
  const { whatsapp, address } = profile.contact;

  return (
    <Stack spacing={4}>
      {(whatsapp || address) && (
        <Section title="Contacto">
          <Stack spacing={2}>
            {whatsapp && (
              <Button
                variant="contained"
                size="large"
                startIcon={<WhatsAppIcon />}
                href={whatsappUrl(whatsapp, 'Hola, quiero información sobre Xtreme Center.')}
                target="_blank"
                rel="noopener noreferrer"
              >
                WhatsApp {formatPhone(whatsapp)}
              </Button>
            )}
            {address && (
              <Paper variant="outlined" sx={{ p: 2, display: 'flex', gap: 1.5, alignItems: 'flex-start' }}>
                <LocationOnIcon color="primary" />
                <Typography sx={{ whiteSpace: 'pre-line' }}>{address}</Typography>
              </Paper>
            )}
          </Stack>
        </Section>
      )}

      <Section title="Precios">
        {profile.plans.length === 0 ? (
          <Typography color="text.secondary">Consulta los precios por WhatsApp.</Typography>
        ) : (
          <Paper variant="outlined">
            <List disablePadding>
              {profile.plans.map((plan, index) => (
                <ListItem key={plan.name} divider={index < profile.plans.length - 1}>
                  <ListItemText primary={plan.name} secondary={planDaysText(plan.days)} />
                  <Typography variant="h6" component="p" sx={{ color: 'primary.main', fontWeight: 700 }}>
                    {formatColones(plan.price)}
                  </Typography>
                </ListItem>
              ))}
            </List>
          </Paper>
        )}
      </Section>

      <Section title="Horario de atención">
        <Paper variant="outlined">
          <List disablePadding dense>
            {week.map((day, index) => (
              <ListItem key={day.day} divider={index < week.length - 1}>
                <ListItemText
                  primary={dayHeading(day.day, today)}
                  secondary={day.specialDayName ? `Horario especial: ${day.specialDayName}` : undefined}
                  slotProps={{ secondary: { color: 'warning.main' } }}
                  sx={{ flex: '1 1 40%' }}
                />
                <Typography
                  variant="body2"
                  sx={{ textAlign: 'right', color: day.isClosed ? 'text.secondary' : 'text.primary', flex: '1 1 60%' }}
                >
                  {dayHoursText(day)}
                </Typography>
              </ListItem>
            ))}
          </List>
        </Paper>
      </Section>

      <Section title="Clases de la semana">
        {classDays.length === 0 ? (
          <Typography color="text.secondary">No hay Clases en los próximos 7 días.</Typography>
        ) : (
          <Stack spacing={2}>
            {classDays.map((day) => (
              <Box key={day.day}>
                <Typography variant="subtitle2" color="text.secondary" sx={{ mb: 0.5 }}>
                  {dayHeading(day.day, today)}
                </Typography>
                <ClassList occurrences={day.occurrences} />
              </Box>
            ))}
          </Stack>
        )}
      </Section>

      {specialDays.length > 0 && (
        <Section title="Próximos Horarios especiales">
          <Paper variant="outlined">
            <List disablePadding dense>
              {specialDays.map((day, index) => (
                <ListItem key={day.day} divider={index < specialDays.length - 1}>
                  <ListItemText primary={`${dayHeading(day.day, today)} · ${day.specialDayName}`} secondary={dayHoursText(day)} />
                </ListItem>
              ))}
            </List>
          </Paper>
        </Section>
      )}
    </Stack>
  );
}
