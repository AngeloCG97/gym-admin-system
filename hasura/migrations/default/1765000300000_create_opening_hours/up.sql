-- Horario de atención: rangos por día de la semana (ISO: 1 = lunes … 7 = domingo).
-- Un día puede tener varios rangos (p. ej. 5:00–12:00 y 14:00–21:00); un día sin rangos está cerrado.
-- `closes_at` puede ser 24:00 (medianoche); no hay rangos que crucen la medianoche.
CREATE TABLE public.opening_hours (
    id         uuid        PRIMARY KEY DEFAULT gen_random_uuid(),
    weekday    smallint    NOT NULL CHECK (weekday BETWEEN 1 AND 7),
    opens_at   time        NOT NULL,
    closes_at  time        NOT NULL,
    created_at timestamptz NOT NULL DEFAULT now(),
    CONSTRAINT opening_hours_range_check CHECK (opens_at < closes_at)
);

CREATE INDEX opening_hours_weekday_idx ON public.opening_hours (weekday, opens_at);

COMMENT ON TABLE public.opening_hours IS 'Horario de atención: un rango de horas de un día de la semana (ISO 1 = lunes … 7 = domingo).';

-- Spanish weekday name for messages (ISO weekday).
CREATE FUNCTION public.weekday_name(weekday integer) RETURNS text
LANGUAGE sql IMMUTABLE AS $$
  SELECT (ARRAY['lunes', 'martes', 'miércoles', 'jueves', 'viernes', 'sábado', 'domingo'])[weekday]
$$;

-- Ranges of the same day must not overlap (touching is fine: 5:00–12:00 and 12:00–14:00).
-- The advisory lock serializes writers of the same day so two concurrent inserts cannot both pass.
CREATE FUNCTION public.opening_hours_check_overlap() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
  PERFORM pg_advisory_xact_lock(hashtextextended('opening_hours:' || NEW.weekday, 0));
  IF EXISTS (
    SELECT 1 FROM public.opening_hours o
    WHERE o.weekday = NEW.weekday
      AND o.id <> NEW.id
      AND o.opens_at < NEW.closes_at
      AND NEW.opens_at < o.closes_at
  ) THEN
    RAISE EXCEPTION 'Los rangos del % se traslapan', public.weekday_name(NEW.weekday)
      USING ERRCODE = 'invalid_parameter_value';
  END IF;
  RETURN NEW;
END;
$$;

CREATE TRIGGER opening_hours_check_overlap
  BEFORE INSERT OR UPDATE ON public.opening_hours
  FOR EACH ROW EXECUTE FUNCTION public.opening_hours_check_overlap();
