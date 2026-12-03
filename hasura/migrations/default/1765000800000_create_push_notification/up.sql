-- Notificaciones push (ADR-0003). Solo Hapi escribe en estas tablas (con el admin secret).

-- Suscripción Web Push de un dispositivo de un Cliente (un Cliente puede tener varias).
-- Sin permisos de Hasura para ningún rol: las llaves `p256dh`/`auth` solo las usa Hapi.
CREATE TABLE public.push_subscription (
    id              uuid        PRIMARY KEY DEFAULT gen_random_uuid(),
    customer_id     uuid        NOT NULL REFERENCES public.customer (id) ON DELETE CASCADE,
    endpoint        text        NOT NULL UNIQUE CHECK (endpoint LIKE 'https://%'),
    p256dh          text        NOT NULL CHECK (length(p256dh) > 0),
    auth            text        NOT NULL CHECK (length(auth) > 0),
    user_agent      text,
    created_at      timestamptz NOT NULL DEFAULT now(),
    last_success_at timestamptz
);

CREATE INDEX push_subscription_customer_idx ON public.push_subscription (customer_id);

COMMENT ON TABLE public.push_subscription IS 'Suscripción Web Push de un dispositivo de un Cliente; solo la usa Hapi.';

-- Tipos de Notificación (CONTEXT.md). Enum de Hasura.
CREATE TABLE public.notification_kind (
    value   text PRIMARY KEY,
    comment text NOT NULL
);

INSERT INTO public.notification_kind (value, comment) VALUES
    ('due_soon', 'Por vencer'),
    ('due_today', 'Vence hoy'),
    ('special_day', 'Horario especial'),
    ('class_cancelled', 'Clase cancelada');

-- Notificación de un Cliente: su historial y la garantía de que cada una sale una sola vez
-- (única por Cliente, tipo, fecha de referencia y referencia; NULLS NOT DISTINCT para `reference_id` nulo).
CREATE TABLE public.notification (
    id             uuid        PRIMARY KEY DEFAULT gen_random_uuid(),
    customer_id    uuid        NOT NULL REFERENCES public.customer (id) ON DELETE CASCADE,
    kind           text        NOT NULL REFERENCES public.notification_kind (value) ON UPDATE CASCADE ON DELETE RESTRICT,
    reference_date date        NOT NULL,
    reference_id   uuid,
    title          text        NOT NULL CHECK (length(trim(title)) > 0),
    body           text        NOT NULL,
    -- Ruta dentro de la app, sin basePath (p. ej. `/cliente/`).
    url            text        NOT NULL DEFAULT '/cliente/' CHECK (url LIKE '/%'),
    created_at     timestamptz NOT NULL DEFAULT now(),
    -- Dispositivos que aceptaron el push (0 si el Cliente no tiene suscripciones o el push está deshabilitado).
    sent_count     integer     NOT NULL DEFAULT 0 CHECK (sent_count >= 0),
    CONSTRAINT notification_once_key UNIQUE NULLS NOT DISTINCT (customer_id, kind, reference_date, reference_id)
);

CREATE INDEX notification_customer_created_idx ON public.notification (customer_id, created_at DESC);

COMMENT ON TABLE public.notification IS 'Notificación de un Cliente: historial y control de envío único.';
