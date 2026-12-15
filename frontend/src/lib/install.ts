import { isIos } from './push';

/** Chromium's `beforeinstallprompt` event (not in the DOM typings). */
export interface BeforeInstallPromptEvent extends Event {
  prompt(): Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>;
}

/**
 * What "Instalar aplicación" in the side menu does:
 * - `installed`: already opened as the installed app: the option is hidden.
 * - `prompt`: the browser offered its install dialog (Chrome/Edge/Samsung Internet): show it.
 * - `ios`: iPhone/iPad: explain Compartir → "Agregar a pantalla de inicio" (Safari has no install API).
 * - `manual`: any other browser: explain the browser menu → "Instalar aplicación" / "Agregar a pantalla de inicio".
 */
export type InstallMode = 'installed' | 'prompt' | 'ios' | 'manual';

export function installMode({
  standalone,
  userAgent,
  maxTouchPoints,
  hasPrompt,
}: {
  standalone: boolean;
  userAgent: string;
  maxTouchPoints: number;
  hasPrompt: boolean;
}): InstallMode {
  if (standalone) return 'installed';
  if (hasPrompt) return 'prompt';
  if (isIos(userAgent, maxTouchPoints)) return 'ios';
  return 'manual';
}

// --- Browser store: keeps the deferred `beforeinstallprompt` event for the menu option. ---

let deferred: BeforeInstallPromptEvent | null = null;
let installed = false;
const listeners = new Set<() => void>();
const emit = () => listeners.forEach((l) => l());

// Registered when this module loads (imported from the root Providers), so an event fired before the
// side menu mounts (e.g. on /login/) is not lost.
if (typeof window !== 'undefined') {
  window.addEventListener('beforeinstallprompt', (event) => {
    event.preventDefault(); // keep it for our own button instead of the browser's mini-infobar
    deferred = event as BeforeInstallPromptEvent;
    emit();
  });
  window.addEventListener('appinstalled', () => {
    deferred = null;
    installed = true;
    emit();
  });
}

export function subscribeInstall(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

/** Snapshot for `useSyncExternalStore`: a string so it compares by value. */
export function installSnapshot(): InstallMode {
  const nav = navigator as Navigator & { standalone?: boolean };
  return installMode({
    standalone: installed || window.matchMedia?.('(display-mode: standalone)').matches === true || nav.standalone === true,
    userAgent: nav.userAgent,
    maxTouchPoints: nav.maxTouchPoints ?? 0,
    hasPrompt: deferred !== null,
  });
}

/** Shows the browser's install dialog; the event can be used only once. True when the user accepted. */
export async function promptInstall(): Promise<boolean> {
  const event = deferred;
  if (!event) return false;
  deferred = null;
  emit();
  await event.prompt();
  const { outcome } = await event.userChoice;
  return outcome === 'accepted';
}
