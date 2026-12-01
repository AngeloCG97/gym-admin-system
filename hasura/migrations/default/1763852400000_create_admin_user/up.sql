-- Administrador: logs in through Hapi (POST /auth/login) with username + password.
-- Only Hapi reads this table, using the Hasura admin secret; no role (`admin`, `customer`)
-- has permissions on it, so it is not part of any role's GraphQL schema.
CREATE TABLE public.admin_user (
    id            uuid        PRIMARY KEY DEFAULT gen_random_uuid(),
    username      text        NOT NULL UNIQUE CHECK (length(trim(username)) > 0),
    password_hash text        NOT NULL,
    created_at    timestamptz NOT NULL DEFAULT now()
);

COMMENT ON TABLE public.admin_user IS 'Administrador del Gimnasio (contraseña con bcrypt).';
