'use client';

import InstallMobileIcon from '@mui/icons-material/InstallMobile';
import Button from '@mui/material/Button';
import Dialog from '@mui/material/Dialog';
import DialogActions from '@mui/material/DialogActions';
import DialogContent from '@mui/material/DialogContent';
import DialogTitle from '@mui/material/DialogTitle';
import ListItemButton from '@mui/material/ListItemButton';
import ListItemIcon from '@mui/material/ListItemIcon';
import ListItemText from '@mui/material/ListItemText';
import Typography from '@mui/material/Typography';
import { useState, useSyncExternalStore } from 'react';
import { installSnapshot, promptInstall, subscribeInstall, type InstallMode } from '@/lib/install';

const STEPS: Record<'ios' | 'manual', { intro: string; steps: string[] }> = {
  ios: {
    intro: 'En iPhone o iPad, desde Safari:',
    steps: [
      'Toca el botón Compartir (el cuadro con la flecha hacia arriba).',
      'Elige "Agregar a pantalla de inicio".',
      'Toca "Agregar". La app aparece en tu pantalla de inicio.',
    ],
  },
  manual: {
    intro: 'Desde el navegador:',
    steps: [
      'Abre el menú del navegador (⋮ o ⋯).',
      'Elige "Instalar aplicación" o "Agregar a pantalla de inicio".',
      'Confirma. La app aparece en tu pantalla de inicio o escritorio.',
    ],
  },
};

/**
 * "Instalar aplicación" in the side menu (both roles). Opens the browser's install dialog when it offered
 * one; otherwise shows the steps (iPhone: Compartir → Agregar a pantalla de inicio). Hidden once installed.
 */
export function InstallAppItem({ onDone }: { onDone?: () => void }) {
  // Server snapshot 'installed': nothing is rendered in the static HTML, the option appears after hydration.
  const mode = useSyncExternalStore<InstallMode>(subscribeInstall, installSnapshot, () => 'installed');
  const [help, setHelp] = useState<'ios' | 'manual' | null>(null);

  if (mode === 'installed') return null;

  const onClick = async () => {
    if (mode === 'prompt') {
      onDone?.();
      await promptInstall();
    } else {
      setHelp(mode);
    }
  };

  const close = () => {
    setHelp(null);
    onDone?.();
  };

  return (
    <>
      <ListItemButton onClick={onClick} sx={{ borderRadius: 2, mb: 0.5 }}>
        <ListItemIcon sx={{ minWidth: 40 }}>
          <InstallMobileIcon color="primary" />
        </ListItemIcon>
        <ListItemText primary="Instalar aplicación" />
      </ListItemButton>
      <Dialog open={help !== null} onClose={close} fullWidth maxWidth="xs">
        <DialogTitle>Instalar aplicación</DialogTitle>
        {help && (
          <DialogContent>
            <Typography sx={{ mb: 1 }}>{STEPS[help].intro}</Typography>
            <ol style={{ margin: 0, paddingLeft: '1.25rem' }}>
              {STEPS[help].steps.map((step) => (
                <li key={step}>
                  <Typography>{step}</Typography>
                </li>
              ))}
            </ol>
          </DialogContent>
        )}
        <DialogActions>
          <Button onClick={close} variant="contained">
            Entendido
          </Button>
        </DialogActions>
      </Dialog>
    </>
  );
}
