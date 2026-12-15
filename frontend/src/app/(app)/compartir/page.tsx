'use client';

import ContentCopyIcon from '@mui/icons-material/ContentCopy';
import OpenInNewIcon from '@mui/icons-material/OpenInNew';
import ShareIcon from '@mui/icons-material/Share';
import WhatsAppIcon from '@mui/icons-material/WhatsApp';
import Button from '@mui/material/Button';
import Card from '@mui/material/Card';
import CardContent from '@mui/material/CardContent';
import Stack from '@mui/material/Stack';
import Typography from '@mui/material/Typography';
import { useSyncExternalStore } from 'react';
import { useNotify } from '@/components/feedback/FeedbackProvider';
import { PageHeader } from '@/components/layout/PageHeader';
import { SHARE_TEXT, SHARE_TITLE, profileUrl } from '@/lib/gym-profile';

const noSubscribe = () => () => {};

/**
 * Compartir (Administrador): shares the link to the public profile (/perfil/) with the device's share sheet
 * (`navigator.share`). Without it (most desktop browsers): copy the link or send it by WhatsApp.
 */
export default function SharePage() {
  const notify = useNotify();
  // Browser-only values (the static HTML has none): read after hydration, never change afterwards.
  const url = useSyncExternalStore(noSubscribe, () => profileUrl(window.location.origin), () => '');
  const canShare = useSyncExternalStore(noSubscribe, () => typeof navigator.share === 'function', () => false);

  const share = async () => {
    try {
      await navigator.share({ title: SHARE_TITLE, text: SHARE_TEXT, url });
    } catch (error) {
      // AbortError: the user closed the share sheet; nothing to report.
      if (!(error instanceof DOMException && error.name === 'AbortError')) {
        notify.error('No se pudo abrir el menú de compartir. Copie el enlace.');
      }
    }
  };

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(url);
      notify.success('Enlace copiado');
    } catch {
      notify.error('No se pudo copiar el enlace');
    }
  };

  return (
    <>
      <PageHeader title="Compartir" />
      <Card variant="outlined" sx={{ maxWidth: 560 }}>
        <CardContent>
          <Stack spacing={2}>
            <Typography>
              Comparta el perfil público del Gimnasio. Cualquier persona puede abrirlo sin iniciar sesión y ver el
              contacto, el horario, las Clases y los precios de las Modalidades.
            </Typography>
            <Typography variant="body2" color="text.secondary" sx={{ wordBreak: 'break-all' }}>
              {url}
            </Typography>
            {canShare && (
              <Button variant="contained" size="large" startIcon={<ShareIcon />} onClick={share} disabled={!url}>
                Compartir perfil
              </Button>
            )}
            <Stack direction={{ xs: 'column', sm: 'row' }} spacing={1}>
              <Button variant={canShare ? 'outlined' : 'contained'} startIcon={<ContentCopyIcon />} onClick={copy} disabled={!url}>
                Copiar enlace
              </Button>
              <Button
                variant="outlined"
                startIcon={<WhatsAppIcon />}
                href={`https://wa.me/?text=${encodeURIComponent(`${SHARE_TEXT} ${url}`)}`}
                target="_blank"
                rel="noopener noreferrer"
                disabled={!url}
              >
                WhatsApp
              </Button>
              <Button variant="text" startIcon={<OpenInNewIcon />} href={url} target="_blank" rel="noopener" disabled={!url}>
                Ver perfil
              </Button>
            </Stack>
          </Stack>
        </CardContent>
      </Card>
    </>
  );
}
