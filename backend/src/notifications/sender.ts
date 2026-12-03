import webpush from 'web-push';
import type { VapidConfig } from '../config.ts';
import type { StoredPushSubscription } from './subscriptions.ts';

/** JSON sent in each push; `frontend/pwa/sw.template.js` reads it in its `push` handler. */
export interface PushPayload {
  title: string;
  body: string;
  /** Route inside the app without basePath. */
  url: string;
  /** Same tag → a newer notification replaces the older one on the device. */
  tag: string;
}

/**
 * Result of one push: `ok`, `gone` (404/410: the push service forgot the subscription, delete it) or
 * `failed` (anything else: keep the subscription, it may work next time).
 */
export type PushResult = { status: 'ok' } | { status: 'gone' } | { status: 'failed'; error: string };

/** Port to the Web Push services; unit tests use a fake (never a real push service). */
export interface PushSender {
  send(subscription: StoredPushSubscription, payload: PushPayload): Promise<PushResult>;
}

/** A push for a due date or tomorrow's schedule is useless after half a day. */
const TTL_SECONDS = 12 * 60 * 60;

/** Sender backed by the `web-push` library with the VAPID keys of `config.ts`. */
export function webPushSender(vapid: VapidConfig): PushSender {
  const options = {
    vapidDetails: { subject: vapid.subject, publicKey: vapid.publicKey, privateKey: vapid.privateKey },
    TTL: TTL_SECONDS,
    timeout: 10_000,
  };
  return {
    async send(subscription, payload) {
      try {
        await webpush.sendNotification(
          { endpoint: subscription.endpoint, keys: { p256dh: subscription.p256dh, auth: subscription.auth } },
          JSON.stringify(payload),
          options,
        );
        return { status: 'ok' };
      } catch (error) {
        if (error instanceof webpush.WebPushError) {
          if (error.statusCode === 404 || error.statusCode === 410) return { status: 'gone' };
          return { status: 'failed', error: `HTTP ${error.statusCode}: ${error.body || error.message}` };
        }
        return { status: 'failed', error: error instanceof Error ? error.message : String(error) };
      }
    },
  };
}
