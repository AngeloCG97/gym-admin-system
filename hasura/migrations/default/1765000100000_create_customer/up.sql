-- Cliente: person who trains at the Gimnasio (CONTEXT.md). Created by the Administrador through Hapi
-- (POST /customers), which generates the Contraseña temporal and stores only its bcrypt hash.
-- `password_hash` is never exposed to any Hasura role; only Hapi reads it (admin secret).
-- `usual_plan_id` (Modalidad habitual) is added by T05, once `plan` exists.
CREATE TABLE public.customer (
    id                      uuid        PRIMARY KEY DEFAULT gen_random_uuid(),
    name                    text        NOT NULL CHECK (length(trim(name)) > 0),
    -- Costa Rica phone, normalized to exactly 8 digits (no dashes/spaces). Also the Cliente's login.
    phone                   text        NOT NULL
                                        CONSTRAINT customer_phone_key UNIQUE
                                        CONSTRAINT customer_phone_format CHECK (phone ~ '^[0-9]{8}$'),
    password_hash           text        NOT NULL,
    -- True after creation and after "Restablecer acceso": the Cliente must choose a new password (T03).
    must_change_password    boolean     NOT NULL DEFAULT true,
    -- Cédula (free text: national and foreign ids have different formats).
    national_id             text        CHECK (national_id IS NULL OR length(trim(national_id)) > 0),
    birth_date              date,
    emergency_contact_name  text        CHECK (emergency_contact_name IS NULL OR length(trim(emergency_contact_name)) > 0),
    emergency_contact_phone text        CHECK (emergency_contact_phone IS NULL OR emergency_contact_phone ~ '^[0-9]{8}$'),
    -- Only the Administrador sees them (the `customer` role never gets this column).
    notes                   text,
    created_at              timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX customer_name_idx ON public.customer (lower(name));

COMMENT ON TABLE public.customer IS 'Cliente del Gimnasio (inicia sesión con su teléfono).';
