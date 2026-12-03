import { createHash, timingSafeEqual } from 'node:crypto';
import Boom from '@hapi/boom';
import type { Request, ResponseToolkit, ServerRoute } from '@hapi/hapi';
import Joi from 'joi';
import type { HasuraEvent, NotificationJobs, Slot } from '../notifications/jobs.ts';
import { costaRicaClock } from '../notifications/messages.ts';

/**
 * Notificaciones called by Hasura (ADR-0003), both protected with the header `X-Cron-Secret` = CRON_SECRET:
 *   POST /jobs/notifications   cron triggers (8:00 / 18:00 Costa Rica). Slot from `?slot=`, body `slot` or Hasura's
 *                              cron body `{ payload: { slot }, scheduled_time }`. Optional `today` (YYYY-MM-DD, tests);
 *                              otherwise the Costa Rica date of `scheduled_time`, or of now.
 *                              → 200 { slot, today, notifications: [...], sent, alreadySent, errors }
 *   POST /events/notifications event triggers on INSERT of special_day / class_cancellation (and UPDATE of a
 *                              special_day's date or closed flag) → 200 { action: 'sent' | 'skipped', ... }
 * 401 without the right secret; 503 when CRON_SECRET is not configured. When some Cliente failed the answer is 500
 * (with the same body) so Hasura retries: what was already stored answers `already_sent`.
 */

export const CRON_SECRET_HEADER = 'x-cron-secret';

const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/;

const jobSchema = Joi.object({
  slot: Joi.string().valid('morning', 'evening'),
  today: Joi.string()
    .pattern(ISO_DATE)
    .custom((v: string, helpers) => (new Date(`${v}T00:00:00Z`).toISOString().startsWith(v) ? v : helpers.error('any.invalid'))),
  scheduled_time: Joi.date().iso(),
  payload: Joi.object({ slot: Joi.string().valid('morning', 'evening') }).unknown(true).allow(null),
})
  .unknown(true)
  .allow(null);

const eventSchema = Joi.object({
  table: Joi.object({ name: Joi.string().required() }).unknown(true).required(),
  event: Joi.object({
    op: Joi.string().required(),
    data: Joi.object({ old: Joi.object().allow(null), new: Joi.object().allow(null) }).unknown(true).required(),
  })
    .unknown(true)
    .required(),
}).unknown(true);

function digest(value: string): Buffer {
  return createHash('sha256').update(value).digest();
}

/** Constant-time comparison (hashing first makes both sides the same length). */
export function checkCronSecret(header: unknown, secret: string | null): void {
  if (!secret) throw Boom.serverUnavailable('CRON_SECRET no está configurado');
  if (typeof header !== 'string' || !timingSafeEqual(digest(header), digest(secret))) {
    throw Boom.unauthorized('Secreto inválido');
  }
}

function withStatus<T extends { errors: number }>(h: ResponseToolkit, body: T) {
  return h.response(body).code(body.errors > 0 ? 500 : 200);
}

export function jobRoutes(deps: { jobs: NotificationJobs; cronSecret: string | null; now?: () => Date }): ServerRoute[] {
  const now = deps.now ?? (() => new Date());

  return [
    {
      method: 'POST',
      path: '/jobs/notifications',
      options: { auth: false },
      handler: async (request: Request, h: ResponseToolkit) => {
        checkCronSecret(request.headers[CRON_SECRET_HEADER], deps.cronSecret);
        const { value, error } = jobSchema.validate(request.payload ?? null);
        if (error) throw Boom.badRequest(`Datos inválidos: ${error.message}`);
        const body = (value ?? {}) as { slot?: Slot; today?: string; scheduled_time?: Date; payload?: { slot?: Slot } };
        const querySlot = request.query.slot as unknown;
        const slot = body.slot ?? body.payload?.slot ?? querySlot;
        if (slot !== 'morning' && slot !== 'evening') throw Boom.badRequest('slot debe ser "morning" o "evening"');
        const today = body.today ?? costaRicaClock(body.scheduled_time ?? now()).today;
        return withStatus(h, await deps.jobs.runSlot(slot, today));
      },
    },
    {
      method: 'POST',
      path: '/events/notifications',
      options: { auth: false },
      handler: async (request: Request, h: ResponseToolkit) => {
        checkCronSecret(request.headers[CRON_SECRET_HEADER], deps.cronSecret);
        const { value, error } = eventSchema.validate(request.payload ?? null);
        if (error || !value) throw Boom.badRequest('Evento inválido');
        const result = await deps.jobs.handleEvent(value as HasuraEvent, now());
        const errors = result.notifications.reduce((n, s) => n + s.errors, 0);
        return withStatus(h, { ...result, errors });
      },
    },
  ];
}
