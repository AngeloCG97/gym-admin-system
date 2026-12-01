-- Horario especial: excepción al Horario de atención para una fecha (feriado, mantenimiento…).
-- Ese día el Gimnasio está cerrado (`is_closed`) o abre con sus propios rangos (`special_day_range`),
-- que reemplazan a los del día de la semana. Una sola por fecha.
CREATE TABLE public.special_day (
    id         uuid        PRIMARY KEY DEFAULT gen_random_uuid(),
    date       date        NOT NULL UNIQUE,
    name       text        NOT NULL CHECK (length(trim(name)) > 0),
    is_closed  boolean     NOT NULL DEFAULT false,
    created_at timestamptz NOT NULL DEFAULT now()
);

COMMENT ON TABLE public.special_day IS 'Horario especial: cerrado o con rangos propios en una fecha; reemplaza al Horario de atención.';

CREATE TABLE public.special_day_range (
    id             uuid        PRIMARY KEY DEFAULT gen_random_uuid(),
    special_day_id uuid        NOT NULL REFERENCES public.special_day (id) ON DELETE CASCADE,
    opens_at       time        NOT NULL,
    closes_at      time        NOT NULL,
    created_at     timestamptz NOT NULL DEFAULT now(),
    CONSTRAINT special_day_range_range_check CHECK (opens_at < closes_at)
);

CREATE INDEX special_day_range_special_day_idx ON public.special_day_range (special_day_id, opens_at);

COMMENT ON TABLE public.special_day_range IS 'Rango de horas en que abre el Gimnasio durante un Horario especial.';

-- Ranges of the same Horario especial must not overlap (same rule as opening_hours).
CREATE FUNCTION public.special_day_range_check_overlap() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
  PERFORM pg_advisory_xact_lock(hashtextextended('special_day_range:' || NEW.special_day_id, 0));
  IF EXISTS (
    SELECT 1 FROM public.special_day_range r
    WHERE r.special_day_id = NEW.special_day_id
      AND r.id <> NEW.id
      AND r.opens_at < NEW.closes_at
      AND NEW.opens_at < r.closes_at
  ) THEN
    RAISE EXCEPTION 'Los rangos del Horario especial se traslapan'
      USING ERRCODE = 'invalid_parameter_value';
  END IF;
  RETURN NEW;
END;
$$;

CREATE TRIGGER special_day_range_check_overlap
  BEFORE INSERT OR UPDATE ON public.special_day_range
  FOR EACH ROW EXECUTE FUNCTION public.special_day_range_check_overlap();

-- A closed Horario especial has no ranges; an open one has at least one. Checked at commit
-- (deferred) so a nested insert, or "update + delete ranges + insert ranges" in one GraphQL
-- mutation, is validated once everything is written.
CREATE FUNCTION public.special_day_check_ranges() RETURNS trigger
LANGUAGE plpgsql AS $$
DECLARE
  v_id     uuid;
  v_closed boolean;
  v_ranges integer;
BEGIN
  IF TG_TABLE_NAME = 'special_day' THEN
    v_id := NEW.id;
  ELSIF TG_OP = 'DELETE' THEN
    v_id := OLD.special_day_id;
  ELSE
    v_id := NEW.special_day_id;
  END IF;

  SELECT is_closed INTO v_closed FROM public.special_day WHERE id = v_id;
  IF NOT FOUND THEN
    RETURN NULL; -- the Horario especial was deleted (its ranges cascade)
  END IF;
  SELECT count(*) INTO v_ranges FROM public.special_day_range WHERE special_day_id = v_id;

  IF v_closed AND v_ranges > 0 THEN
    RAISE EXCEPTION 'Un Horario especial cerrado no tiene rangos'
      USING ERRCODE = 'invalid_parameter_value';
  END IF;
  IF NOT v_closed AND v_ranges = 0 THEN
    RAISE EXCEPTION 'El Horario especial necesita al menos un rango o estar cerrado'
      USING ERRCODE = 'invalid_parameter_value';
  END IF;
  RETURN NULL;
END;
$$;

CREATE CONSTRAINT TRIGGER special_day_check_ranges
  AFTER INSERT OR UPDATE ON public.special_day
  DEFERRABLE INITIALLY DEFERRED
  FOR EACH ROW EXECUTE FUNCTION public.special_day_check_ranges();

CREATE CONSTRAINT TRIGGER special_day_range_check_ranges
  AFTER INSERT OR UPDATE OR DELETE ON public.special_day_range
  DEFERRABLE INITIALLY DEFERRED
  FOR EACH ROW EXECUTE FUNCTION public.special_day_check_ranges();
