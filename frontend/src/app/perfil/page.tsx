'use client';

import LocationOnIcon from '@mui/icons-material/LocationOn';
import WhatsAppIcon from '@mui/icons-material/WhatsApp';
import Alert from '@mui/material/Alert';
import AlertTitle from '@mui/material/AlertTitle';
import Box from '@mui/material/Box';
import Button from '@mui/material/Button';
import Container from '@mui/material/Container';
import LinearProgress from '@mui/material/LinearProgress';
import Paper from '@mui/material/Paper';
import Stack from '@mui/material/Stack';
import Typography from '@mui/material/Typography';
import { useQuery } from '@tanstack/react-query';
import NextLink from 'next/link';
import { useState, type ReactNode } from 'react';
import { Loading } from '@/components/feedback/Loading';
import { Logo } from '@/components/layout/Logo';
import { todayIso } from '@/lib/dates';
import { fetchGymProfile, planDaysText, type GymProfile } from '@/lib/gym-profile';
import { formatColones } from '@/lib/money';
import { formatPhone, whatsappUrl } from '@/lib/phone';
import { upcomingNotices, weeklyClassRows, weeklyHoursRows } from './profile';

/**
 * Public profile of the Gimnasio (no session), compact so it fits in little scroll: contact, Avisos (Horarios
 * especiales and Clases canceladas), Precios (Modalidades) as tiles, and the weekly Horario de atención and Clases
 * with equal days merged (two columns on wide screens). The Administrador shares its link from "Compartir".
 */
export default function GymProfilePage() {
  const [waking, setWaking] = useState(false);
  const { data, isPending, isError, refetch } = useQuery({
    queryKey: ['gym-profile'],
    queryFn: () => fetchGymProfile({ onWaking: () => setWaking(true) }),
    retry: false,
  });

  return (
    <Container maxWidth="md" sx={{ py: { xs: 2, sm: 4 } }}>
      <Stack direction="row" spacing={2} sx={{ alignItems: 'center', mb: 2.5 }}>
        <Logo height={48} />
        <Box>
          <Typography variant="h5" component="h1" sx={{ fontWeight: 700, lineHeight: 1.2 }}>
            Xtreme Center
          </Typography>
          <Typography variant="body2" color="text.secondary">
            Gimnasio en Cairo, Siquirres
          </Typography>
        </Box>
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

      <Typography variant="body2" color="text.secondary" align="center" sx={{ mt: 3 }}>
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
    <Box component="section" sx={{ minWidth: 0 }}>
      <Typography variant="overline" component="h2" color="text.secondary" sx={{ display: 'block', lineHeight: 2 }}>
        {title}
      </Typography>
      {children}
    </Box>
  );
}

/** One line per row: label on the left, value on the right (wraps under it on narrow screens). */
function Row({ label, value, detail, last }: { label: string; value: string; detail?: string | null; last: boolean }) {
  return (
    <Box
      sx={{
        display: 'flex',
        flexWrap: 'wrap',
        columnGap: 2,
        rowGap: 0.25,
        justifyContent: 'space-between',
        px: 2,
        py: 1.25,
        borderBottom: last ? 0 : 1,
        borderColor: 'divider',
      }}
    >
      <Box sx={{ minWidth: 0 }}>
        <Typography sx={{ fontWeight: 600 }}>{label}</Typography>
        {detail && (
          <Typography variant="body2" color="text.secondary">
            {detail}
          </Typography>
        )}
      </Box>
      <Typography variant="body2" sx={{ color: value === 'Cerrado' ? 'text.secondary' : 'text.primary', alignSelf: 'center' }}>
        {value}
      </Typography>
    </Box>
  );
}

function ProfileContent({ profile }: { profile: GymProfile }) {
  const today = todayIso();
  const hours = weeklyHoursRows(profile.weeklyHours);
  const classes = weeklyClassRows(profile.weeklyClasses);
  const notices = upcomingNotices(profile, today);
  const { whatsapp, address } = profile.contact;

  return (
    <Stack spacing={3}>
      {(whatsapp || address) && (
        <Stack direction={{ xs: 'column', sm: 'row' }} spacing={1.5} sx={{ alignItems: { sm: 'center' } }}>
          {whatsapp && (
            <Button
              variant="contained"
              size="large"
              startIcon={<WhatsAppIcon />}
              href={whatsappUrl(whatsapp, 'Hola, quiero información sobre Xtreme Center.')}
              target="_blank"
              rel="noopener noreferrer"
              sx={{ flexShrink: 0 }}
            >
              WhatsApp {formatPhone(whatsapp)}
            </Button>
          )}
          {address && (
            <Box sx={{ display: 'flex', gap: 1, alignItems: 'flex-start' }}>
              <LocationOnIcon color="primary" fontSize="small" sx={{ mt: 0.25 }} />
              <Typography variant="body2">{address.split(/\s*\n\s*/).filter(Boolean).join(' · ')}</Typography>
            </Box>
          )}
        </Stack>
      )}

      {notices.length > 0 && (
        <Alert severity="warning" icon={false}>
          <AlertTitle>Avisos</AlertTitle>
          {notices.map((notice) => (
            <Typography key={notice} variant="body2">
              {notice}
            </Typography>
          ))}
        </Alert>
      )}

      <Section title="Precios">
        {profile.plans.length === 0 ? (
          <Typography color="text.secondary">Consulta los precios por WhatsApp.</Typography>
        ) : (
          <Box sx={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(100px, 1fr))', gap: 1 }}>
            {profile.plans.map((plan) => (
              <Paper key={plan.name} variant="outlined" sx={{ p: 1.5, textAlign: 'center' }}>
                <Typography variant="body2" sx={{ fontWeight: 600 }} noWrap>
                  {plan.name}
                </Typography>
                <Typography variant="h6" component="p" sx={{ color: 'primary.main', fontWeight: 700, lineHeight: 1.3 }}>
                  {formatColones(plan.price)}
                </Typography>
                <Typography variant="caption" color="text.secondary">
                  {planDaysText(plan.days)}
                </Typography>
              </Paper>
            ))}
          </Box>
        )}
      </Section>

      <Box sx={{ display: 'grid', gridTemplateColumns: { xs: '1fr', md: '1fr 1fr' }, gap: 3, alignItems: 'start' }}>
        <Section title="Horario de atención">
          <Paper variant="outlined">
            {hours.map((row, index) => (
              <Row key={row.days} label={row.days} value={row.hours} last={index === hours.length - 1} />
            ))}
          </Paper>
        </Section>

        <Section title="Clases">
          {classes.length === 0 ? (
            <Typography color="text.secondary">Por ahora no hay Clases.</Typography>
          ) : (
            <Paper variant="outlined">
              {classes.map((row, index) => (
                <Row
                  key={`${row.name}-${row.days}-${row.time}`}
                  label={row.name}
                  detail={[row.days, row.instructor].filter(Boolean).join(' · ')}
                  value={row.time}
                  last={index === classes.length - 1}
                />
              ))}
            </Paper>
          )}
        </Section>
      </Box>
    </Stack>
  );
}
