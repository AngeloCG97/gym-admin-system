'use client';

import NotificationsActiveIcon from '@mui/icons-material/NotificationsActive';
import Alert from '@mui/material/Alert';
import AlertTitle from '@mui/material/AlertTitle';
import Button from '@mui/material/Button';
import { useCallback, useEffect, useState } from 'react';
import { useNotify } from '@/components/feedback/FeedbackProvider';
import { ApiError, apiPost } from '@/lib/api';
import { config } from '@/lib/config';
import { browserFeatures, pushCardState, pushSupport, urlBase64ToUint8Array, type PushCardState } from '@/lib/push';

/** The app's service worker (registered by `PwaUpdater` in production builds). */
async function appRegistration(): Promise<ServiceWorkerRegistration> {
  const scope = `${config.basePath}/`;
  const existing = await navigator.serviceWorker.getRegistration(scope);
  if (!existing) await navigator.serviceWorker.register(`${config.basePath}/sw.js`, { scope });
  return navigator.serviceWorker.ready;
}

async function currentState(): Promise<PushCardState> {
  const support = pushSupport(browserFeatures());
  const configured = config.vapidPublicKey !== '';
  if (!configured || support !== 'supported') {
    return pushCardState({ configured, support, permission: null, subscribed: false });
  }
  const registration = await navigator.serviceWorker.getRegistration(`${config.basePath}/`);
  const subscribed = (await registration?.pushManager.getSubscription()) != null;
  return pushCardState({ configured, support, permission: Notification.permission, subscribed });
}

/**
 * "Activar notificaciones" for the Cliente: asks for permission, subscribes this device
 * (`pushManager.subscribe` with the VAPID public key) and sends it to Hapi (`POST /push/subscribe`).
 * Shows instead: "Notificaciones activadas", instructions to add the app to the home screen (iPhone in the
 * browser) or to allow notifications again (permission denied). Renders nothing when push is not configured.
 * Used on /cliente/notificaciones/ and on the Cliente's Inicio (T11).
 */
export function EnableNotifications() {
  const notify = useNotify();
  const [state, setState] = useState<PushCardState | null>(null);
  const [busy, setBusy] = useState(false);
  const [waking, setWaking] = useState(false);

  const refresh = useCallback(() => {
    currentState()
      .then(setState)
      .catch(() => setState('unsupported'));
  }, []);

  useEffect(refresh, [refresh]);

  const enable = async () => {
    setBusy(true);
    try {
      const permission = await Notification.requestPermission();
      if (permission !== 'granted') {
        setState(permission === 'denied' ? 'denied' : 'available');
        return;
      }
      const registration = await appRegistration();
      const subscription =
        (await registration.pushManager.getSubscription()) ??
        (await registration.pushManager.subscribe({
          userVisibleOnly: true,
          applicationServerKey: urlBase64ToUint8Array(config.vapidPublicKey),
        }));
      await apiPost('/push/subscribe', subscription.toJSON(), { onWaking: () => setWaking(true) });
      setState('enabled');
      notify.success('Notificaciones activadas');
    } catch (error) {
      notify.error(error instanceof ApiError ? error.message : 'No se pudieron activar las notificaciones');
      refresh();
    } finally {
      setBusy(false);
      setWaking(false);
    }
  };

  if (state === null || state === 'hidden') return null;

  if (state === 'enabled') {
    return (
      <Alert severity="success" icon={<NotificationsActiveIcon />}>
        Notificaciones activadas en este dispositivo.
      </Alert>
    );
  }

  if (state === 'ios-install') {
    return (
      <Alert severity="info">
        <AlertTitle>Activa las notificaciones en tu iPhone</AlertTitle>
        Agrega la app a tu pantalla de inicio: en Safari toca Compartir y luego «Agregar a pantalla de inicio». Abre
        Xtreme Center desde ese ícono y vuelve aquí para activar las notificaciones (requiere iOS 16.4 o más reciente).
      </Alert>
    );
  }

  if (state === 'unsupported') {
    return (
      <Alert severity="info">
        Este navegador no permite notificaciones. Agrega la app a tu pantalla de inicio o abre Xtreme Center en Chrome,
        Edge, Firefox o Safari actualizados.
      </Alert>
    );
  }

  if (state === 'denied') {
    return (
      <Alert severity="warning">
        <AlertTitle>Las notificaciones están bloqueadas</AlertTitle>
        Para recibirlas, permite las notificaciones de Xtreme Center en la configuración del sitio de tu navegador (el
        candado junto a la dirección) o, si instalaste la app, en los ajustes de notificaciones del teléfono. Luego
        vuelve a esta página.
      </Alert>
    );
  }

  return (
    <Alert
      severity="info"
      action={
        <Button color="inherit" size="small" onClick={enable} disabled={busy}>
          {busy ? (waking ? 'Despertando el servidor…' : 'Activando…') : 'Activar'}
        </Button>
      }
    >
      Activa las notificaciones para saber cuándo se acerca tu Vencimiento y si hay un Horario especial o se cancela una Clase.
    </Alert>
  );
}
