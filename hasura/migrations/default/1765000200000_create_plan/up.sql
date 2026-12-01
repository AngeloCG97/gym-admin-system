-- Modalidad: forma de pago que define el Administrador (nombre, días corridos que cubre y precio en colones).
-- Los Pagos (T05, tabla `payment`) la referencian con ON DELETE RESTRICT: solo se borra si no tiene Pagos.
CREATE TABLE public.plan (
    id         uuid          PRIMARY KEY DEFAULT gen_random_uuid(),
    name       text          NOT NULL UNIQUE CHECK (length(trim(name)) > 0),
    days       integer       NOT NULL CHECK (days > 0),
    price      numeric(12,2) NOT NULL CHECK (price >= 0),
    created_at timestamptz   NOT NULL DEFAULT now()
);

COMMENT ON TABLE public.plan IS 'Modalidad: nombre, días corridos que cubre y precio (₡).';
