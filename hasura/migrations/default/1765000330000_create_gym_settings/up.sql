-- Datos del Gimnasio: una sola fila (id = true), creada aquí; el Administrador solo la edita.
-- `whatsapp_phone`: número de Costa Rica de 8 dígitos, sin prefijo (el enlace es https://wa.me/506<numero>).
CREATE TABLE public.gym_settings (
    id             boolean     PRIMARY KEY DEFAULT true CHECK (id),
    whatsapp_phone text        CHECK (whatsapp_phone ~ '^[0-9]{8}$'),
    address        text        CHECK (length(trim(address)) > 0),
    updated_at     timestamptz NOT NULL DEFAULT now()
);

COMMENT ON TABLE public.gym_settings IS 'Datos del Gimnasio (fila única): WhatsApp y dirección.';

CREATE FUNCTION public.gym_settings_touch() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
  NEW.updated_at := now();
  RETURN NEW;
END;
$$;

CREATE TRIGGER gym_settings_touch
  BEFORE UPDATE ON public.gym_settings
  FOR EACH ROW EXECUTE FUNCTION public.gym_settings_touch();

INSERT INTO public.gym_settings DEFAULT VALUES;
