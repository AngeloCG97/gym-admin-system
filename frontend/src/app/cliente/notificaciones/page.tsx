'use client';

import Chip from '@mui/material/Chip';
import Paper from '@mui/material/Paper';
import Stack from '@mui/material/Stack';
import Typography from '@mui/material/Typography';
import { useQuery } from '@tanstack/react-query';
import Link from 'next/link';
import { Loading } from '@/components/feedback/Loading';
import { PageHeader } from '@/components/layout/PageHeader';
import { EnableNotifications } from '@/components/notifications/EnableNotifications';
import { gqlRequest } from '@/lib/graphql';
import { formatSentAt, NOTIFICATION_KIND_LABELS, NOTIFICATIONS_QUERY, type NotificationsData } from './notifications';

/** Notificaciones of the Cliente: "Activar notificaciones" on this device and the history (newest first). */
export default function CustomerNotificationsPage() {
  const { data, isPending, isError } = useQuery({
    queryKey: ['notifications'],
    queryFn: () => gqlRequest<NotificationsData>(NOTIFICATIONS_QUERY),
  });

  return (
    <>
      <PageHeader title="Notificaciones" />
      <Stack spacing={2}>
        <EnableNotifications />
        {isPending ? (
          <Loading />
        ) : isError ? (
          <Typography color="error">No se pudieron cargar las Notificaciones.</Typography>
        ) : data.notification.length === 0 ? (
          <Paper variant="outlined" sx={{ p: 3 }}>
            <Typography color="text.secondary">Aún no tienes Notificaciones.</Typography>
          </Paper>
        ) : (
          data.notification.map((n) => (
            <Paper
              key={n.id}
              variant="outlined"
              component={Link}
              href={n.url}
              sx={{ p: 2, display: 'block', color: 'inherit', textDecoration: 'none' }}
            >
              <Stack direction="row" spacing={1} sx={{ alignItems: 'center', mb: 0.5, flexWrap: 'wrap' }}>
                <Chip size="small" label={NOTIFICATION_KIND_LABELS[n.kind] ?? n.kind} />
                <Typography variant="caption" color="text.secondary">
                  {formatSentAt(n.created_at)}
                </Typography>
              </Stack>
              <Typography variant="subtitle1" sx={{ fontWeight: 600 }}>
                {n.title}
              </Typography>
              {n.body && (
                <Typography variant="body2" color="text.secondary">
                  {n.body}
                </Typography>
              )}
            </Paper>
          ))
        )}
      </Stack>
    </>
  );
}
