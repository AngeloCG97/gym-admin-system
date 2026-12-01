'use client';

import ContentCopyIcon from '@mui/icons-material/ContentCopy';
import WhatsAppIcon from '@mui/icons-material/WhatsApp';
import Alert from '@mui/material/Alert';
import Box from '@mui/material/Box';
import Button from '@mui/material/Button';
import Dialog from '@mui/material/Dialog';
import DialogActions from '@mui/material/DialogActions';
import DialogContent from '@mui/material/DialogContent';
import DialogTitle from '@mui/material/DialogTitle';
import Stack from '@mui/material/Stack';
import Typography from '@mui/material/Typography';
import { useNotify } from '@/components/feedback/FeedbackProvider';
import { config } from '@/lib/config';
import { formatPhone, whatsappUrl } from '@/lib/phone';
import { temporaryPasswordMessage } from './customers';

export interface TemporaryPassword {
  name: string;
  phone: string;
  password: string;
}

/**
 * Shows a Contraseña temporal right after creating a Cliente or restablecer su acceso. Hapi returns it only
 * once, so this is the only chance to copy it or send it by WhatsApp.
 */
export function TemporaryPasswordDialog({
  title,
  credentials,
  onClose,
}: {
  title: string;
  credentials: TemporaryPassword;
  onClose: () => void;
}) {
  const notify = useNotify();
  const appUrl = typeof window === 'undefined' ? '' : `${window.location.origin}${config.basePath}/`;
  const message = temporaryPasswordMessage({ ...credentials, appUrl });

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(credentials.password);
      notify.success('Contraseña temporal copiada');
    } catch {
      notify.error('No se pudo copiar; anótala a mano');
    }
  };

  return (
    <Dialog open onClose={(_event, reason) => reason !== 'backdropClick' && onClose()} fullWidth maxWidth="xs">
      <DialogTitle>{title}</DialogTitle>
      <DialogContent>
        <Typography color="text.secondary">
          {credentials.name} · {formatPhone(credentials.phone)}
        </Typography>
        <Typography variant="body2" color="text.secondary" sx={{ mt: 2 }}>
          Contraseña temporal
        </Typography>
        <Box
          sx={{
            fontFamily: 'monospace',
            fontSize: '2rem',
            letterSpacing: '0.3em',
            textAlign: 'center',
            py: 1.5,
            my: 1,
            borderRadius: 1,
            bgcolor: 'background.default',
          }}
          aria-label="Contraseña temporal"
        >
          {credentials.password}
        </Box>
        <Stack spacing={1}>
          <Button variant="outlined" startIcon={<ContentCopyIcon />} onClick={copy}>
            Copiar
          </Button>
          <Button
            variant="contained"
            startIcon={<WhatsAppIcon />}
            href={whatsappUrl(credentials.phone, message)}
            target="_blank"
            rel="noopener noreferrer"
          >
            Enviar por WhatsApp
          </Button>
        </Stack>
        <Alert severity="info" sx={{ mt: 2 }}>
          Solo se muestra esta vez. El Cliente la cambiará por una propia al entrar.
        </Alert>
      </DialogContent>
      <DialogActions>
        <Button onClick={onClose}>Listo</Button>
      </DialogActions>
    </Dialog>
  );
}
