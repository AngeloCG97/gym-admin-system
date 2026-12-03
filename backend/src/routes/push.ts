import Boom from '@hapi/boom';
import type { ServerRoute } from '@hapi/hapi';
import Joi from 'joi';
import { CUSTOMER_ROLE, requireRole } from '../auth/tokens.ts';
import type { NewPushSubscription, PushSubscriptionStore } from '../notifications/subscriptions.ts';

/**
 * Web Push subscriptions of the logged-in Cliente (role `customer`), one per device:
 *   POST /push/subscribe   { endpoint, expirationTime?, keys: { p256dh, auth } } (= `subscription.toJSON()`)
 *                          → 200 { subscribed: true }
 *   POST /push/unsubscribe { endpoint } → 200 { unsubscribed: boolean }
 * The owner is always the token's Cliente, never an id from the payload.
 */

const BASE64URL = /^[A-Za-z0-9_-]+={0,2}$/;
const INVALID = 'La suscripción de notificaciones no es válida';

const endpointSchema = Joi.string().uri({ scheme: ['https'] }).max(2000).required();

const subscribeSchema = Joi.object({
  endpoint: endpointSchema,
  expirationTime: Joi.number().allow(null),
  keys: Joi.object({
    p256dh: Joi.string().pattern(BASE64URL).max(200).required(),
    auth: Joi.string().pattern(BASE64URL).max(100).required(),
  }).required(),
})
  .required()
  .error(new Error(INVALID));

const unsubscribeSchema = Joi.object({ endpoint: endpointSchema }).required().error(new Error(INVALID));

const MAX_USER_AGENT = 500;

/** Validates a `PushSubscription` JSON (400 with a Spanish message) and adds the request's user agent. */
export function toNewPushSubscription(raw: unknown, userAgent: string | undefined): NewPushSubscription {
  const { value, error } = subscribeSchema.validate(raw, { stripUnknown: { objects: true } });
  if (error) throw Boom.badRequest(INVALID);
  const payload = value as { endpoint: string; keys: { p256dh: string; auth: string } };
  return {
    endpoint: payload.endpoint,
    p256dh: payload.keys.p256dh,
    auth: payload.keys.auth,
    userAgent: userAgent?.trim().slice(0, MAX_USER_AGENT) || null,
  };
}

export function pushRoutes(deps: { pushSubscriptions: PushSubscriptionStore; jwt: { secret: string } }): ServerRoute[] {
  return [
    {
      method: 'POST',
      path: '/push/subscribe',
      options: { auth: false },
      handler: async (request) => {
        const { id } = await requireRole(request.headers.authorization as string | undefined, deps.jwt.secret, [
          CUSTOMER_ROLE,
        ]);
        const subscription = toNewPushSubscription(request.payload, request.headers['user-agent'] as string | undefined);
        await deps.pushSubscriptions.save(id, subscription);
        return { subscribed: true };
      },
    },
    {
      method: 'POST',
      path: '/push/unsubscribe',
      options: { auth: false },
      handler: async (request) => {
        const { id } = await requireRole(request.headers.authorization as string | undefined, deps.jwt.secret, [
          CUSTOMER_ROLE,
        ]);
        const { value, error } = unsubscribeSchema.validate(request.payload, { stripUnknown: true });
        if (error) throw Boom.badRequest(INVALID);
        return { unsubscribed: await deps.pushSubscriptions.remove(id, (value as { endpoint: string }).endpoint) };
      },
    },
  ];
}
