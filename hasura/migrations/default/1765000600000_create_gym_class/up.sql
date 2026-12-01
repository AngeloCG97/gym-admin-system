-- Clase: actividad grupal que se repite cada semana (p. ej. Cardio dance, lunes y miércoles 18:00–19:00).
CREATE TABLE public.gym_class (
    id          uuid        PRIMARY KEY DEFAULT gen_random_uuid(),
    name        text        NOT NULL CHECK (length(trim(name)) > 0),
    instructor  text,
    description text,
    created_at  timestamptz NOT NULL DEFAULT now()
);

COMMENT ON TABLE public.gym_class IS 'Clase: actividad grupal semanal con instructor (opcional) y descripción.';

-- Horario de clase: día de la semana (ISO 1 = lunes … 7 = domingo) y horas de una Clase.
-- `ends_at` may be 24:00 (midnight); a Horario de clase never crosses midnight.
CREATE TABLE public.class_schedule (
    id         uuid        PRIMARY KEY DEFAULT gen_random_uuid(),
    class_id   uuid        NOT NULL REFERENCES public.gym_class (id) ON DELETE CASCADE,
    weekday    smallint    NOT NULL CHECK (weekday BETWEEN 1 AND 7),
    starts_at  time        NOT NULL,
    ends_at    time        NOT NULL,
    created_at timestamptz NOT NULL DEFAULT now(),
    CONSTRAINT class_schedule_range_check CHECK (starts_at < ends_at)
);

CREATE INDEX class_schedule_class_idx ON public.class_schedule (class_id);
CREATE INDEX class_schedule_weekday_idx ON public.class_schedule (weekday, starts_at);

COMMENT ON TABLE public.class_schedule IS 'Horario de clase: día de la semana (ISO 1 = lunes … 7 = domingo) y horas de una Clase.';

-- Clase cancelada a mano: una fecha de un Horario de clase que no se da, con motivo opcional.
-- The automatic ones (Horario especial) are not stored: class_occurrences() computes them.
CREATE TABLE public.class_cancellation (
    id                uuid        PRIMARY KEY DEFAULT gen_random_uuid(),
    class_schedule_id uuid        NOT NULL REFERENCES public.class_schedule (id) ON DELETE CASCADE,
    date              date        NOT NULL,
    reason            text,
    created_at        timestamptz NOT NULL DEFAULT now(),
    CONSTRAINT class_cancellation_schedule_date_key UNIQUE (class_schedule_id, date)
);

COMMENT ON TABLE public.class_cancellation IS 'Clase cancelada a mano por el Administrador: una fecha de un Horario de clase, con motivo opcional.';

-- The date of a cancellation must fall on the weekday of its Horario de clase.
CREATE FUNCTION public.class_cancellation_check_weekday() RETURNS trigger
LANGUAGE plpgsql AS $$
DECLARE
  v_weekday smallint;
BEGIN
  SELECT weekday INTO v_weekday FROM public.class_schedule WHERE id = NEW.class_schedule_id;
  IF FOUND AND extract(isodow FROM NEW.date) <> v_weekday THEN
    RAISE EXCEPTION 'La fecha no cae en % (el día de ese horario de la Clase)', public.weekday_name(v_weekday)
      USING ERRCODE = 'invalid_parameter_value';
  END IF;
  RETURN NEW;
END;
$$;

CREATE TRIGGER class_cancellation_check_weekday
  BEFORE INSERT OR UPDATE ON public.class_cancellation
  FOR EACH ROW EXECUTE FUNCTION public.class_cancellation_check_weekday();

-- Moving a Horario de clase to another weekday leaves its cancelled dates on the old weekday: they no
-- longer name a date of the Clase, so they are deleted.
CREATE FUNCTION public.class_schedule_drop_stale_cancellations() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
  DELETE FROM public.class_cancellation WHERE class_schedule_id = NEW.id;
  RETURN NULL;
END;
$$;

CREATE TRIGGER class_schedule_drop_stale_cancellations
  AFTER UPDATE OF weekday ON public.class_schedule
  FOR EACH ROW WHEN (OLD.weekday IS DISTINCT FROM NEW.weekday)
  EXECUTE FUNCTION public.class_schedule_drop_stale_cancellations();
