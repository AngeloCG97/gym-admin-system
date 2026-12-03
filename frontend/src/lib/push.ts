/**
 * Pure helpers of Web Push in the browser (T12). The browser glue (permission, `pushManager.subscribe`,
 * POST /push/subscribe) is in `components/notifications/EnableNotifications.tsx`.
 */

/** VAPID public key (base64url, as `npx web-push generate-vapid-keys` prints it) → `applicationServerKey`. */
export function urlBase64ToUint8Array(base64url: string): Uint8Array<ArrayBuffer> {
  const padded = base64url.trim() + '='.repeat((4 - (base64url.trim().length % 4)) % 4);
  const base64 = padded.replace(/-/g, '+').replace(/_/g, '/');
  const raw = atob(base64);
  const bytes = new Uint8Array(new ArrayBuffer(raw.length));
  for (let i = 0; i < raw.length; i++) bytes[i] = raw.charCodeAt(i);
  return bytes;
}

/** iPhone/iPad, including iPadOS that reports itself as a Mac (it has touch points). */
export function isIos(userAgent: string, maxTouchPoints = 0): boolean {
  if (/iPhone|iPad|iPod/i.test(userAgent)) return true;
  return /Macintosh/i.test(userAgent) && maxTouchPoints > 1;
}

export interface BrowserFeatures {
  userAgent: string;
  maxTouchPoints: number;
  /** `matchMedia('(display-mode: standalone)')` or iOS's `navigator.standalone`: opened as the installed app. */
  standalone: boolean;
  hasServiceWorker: boolean;
  hasPushManager: boolean;
  hasNotification: boolean;
}

/**
 * - `supported`: can subscribe here.
 * - `ios-install`: iPhone/iPad in the browser: push only works once the app is added to the home screen
 *   (iOS 16.4+) and opened from there.
 * - `unsupported`: this browser has no Web Push.
 */
export type PushSupport = 'supported' | 'ios-install' | 'unsupported';

export function pushSupport(f: BrowserFeatures): PushSupport {
  const capable = f.hasServiceWorker && f.hasPushManager && f.hasNotification;
  if (isIos(f.userAgent, f.maxTouchPoints) && !f.standalone) return 'ios-install';
  return capable ? 'supported' : 'unsupported';
}

/**
 * What the "Activar notificaciones" card shows:
 * - `hidden`: push not configured (no `NEXT_PUBLIC_VAPID_PUBLIC_KEY`): nothing is shown.
 * - `ios-install` / `unsupported`: instructions instead of the button.
 * - `denied`: the Cliente blocked notifications: explain how to allow them again.
 * - `enabled`: this device is subscribed.
 * - `available`: show the button.
 */
export type PushCardState = 'hidden' | 'ios-install' | 'unsupported' | 'denied' | 'enabled' | 'available';

export function pushCardState({
  configured,
  support,
  permission,
  subscribed,
}: {
  configured: boolean;
  support: PushSupport;
  permission: NotificationPermission | null;
  subscribed: boolean;
}): PushCardState {
  if (!configured) return 'hidden';
  if (support !== 'supported') return support;
  if (permission === 'denied') return 'denied';
  if (permission === 'granted' && subscribed) return 'enabled';
  return 'available';
}

/** Reads the current browser's features (call only in the browser, e.g. inside `useEffect`). */
export function browserFeatures(): BrowserFeatures {
  const nav = navigator as Navigator & { standalone?: boolean };
  return {
    userAgent: nav.userAgent,
    maxTouchPoints: nav.maxTouchPoints ?? 0,
    standalone: window.matchMedia?.('(display-mode: standalone)').matches === true || nav.standalone === true,
    hasServiceWorker: 'serviceWorker' in nav,
    hasPushManager: 'PushManager' in window,
    hasNotification: 'Notification' in window,
  };
}
