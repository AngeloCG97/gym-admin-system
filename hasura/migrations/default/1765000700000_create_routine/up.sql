-- Rutinas (CONTEXT.md: Plantilla de rutina, Rutina, Día de rutina, Ejercicio).
--
-- One table for both kinds: a row of `routine` WITHOUT `customer_id` is a Plantilla de rutina ("no pertenece a
-- ningún Cliente"); a row WITH `customer_id` is a Rutina of that Cliente. Both have the same shape (name, notes,
-- ordered Días with ordered Ejercicios), so they share `routine_day` / `routine_exercise`, the editor and the
-- GraphQL documents, and "asignar Rutina" is a plain copy between rows of the same tables. Editing a Plantilla
-- never changes the Rutinas copied from it (there is no link back).
CREATE TABLE public.routine (
    id          uuid        PRIMARY KEY DEFAULT gen_random_uuid(),
    -- NULL = Plantilla de rutina. A Cliente's Rutinas go away with the Cliente (owned history).
    customer_id uuid        REFERENCES public.customer (id) ON DELETE CASCADE,
    name        text        NOT NULL CHECK (length(trim(name)) > 0),
    -- Objetivo o notas.
    notes       text,
    -- NULL = active (only meaningful for a Cliente's Rutina). Set by assign_routine when a new one replaces it.
    archived_at timestamptz,
    created_at  timestamptz NOT NULL DEFAULT now(),
    CONSTRAINT routine_template_not_archived CHECK (customer_id IS NOT NULL OR archived_at IS NULL)
);

-- Invariant: at most one active Rutina per Cliente.
CREATE UNIQUE INDEX routine_one_active_per_customer ON public.routine (customer_id)
    WHERE archived_at IS NULL AND customer_id IS NOT NULL;
CREATE INDEX routine_customer_idx ON public.routine (customer_id, created_at);

COMMENT ON TABLE public.routine IS
    'Rutina de un Cliente (customer_id) o Plantilla de rutina (customer_id NULL). archived_at NULL = activa.';

-- Día de rutina: a training session in order ("Día 1 – Pecho y tríceps"), not a day of the week.
CREATE TABLE public.routine_day (
    id         uuid        PRIMARY KEY DEFAULT gen_random_uuid(),
    routine_id uuid        NOT NULL REFERENCES public.routine (id) ON DELETE CASCADE,
    -- Order inside the Rutina (ascending; gaps allowed, the editor renumbers when reordering).
    position   integer     NOT NULL DEFAULT 0,
    name       text        NOT NULL CHECK (length(trim(name)) > 0),
    created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX routine_day_routine_idx ON public.routine_day (routine_id, position);

-- Ejercicio: free text (no catalog). Series, repeticiones, carga and descanso are text: "3-4", "10-12",
-- "al fallo", "20 kg", "barra sola", "90 s".
CREATE TABLE public.routine_exercise (
    id             uuid        PRIMARY KEY DEFAULT gen_random_uuid(),
    routine_day_id uuid        NOT NULL REFERENCES public.routine_day (id) ON DELETE CASCADE,
    position       integer     NOT NULL DEFAULT 0,
    name           text        NOT NULL CHECK (length(trim(name)) > 0),
    sets           text,
    reps           text,
    load           text,
    rest           text,
    notes          text,
    created_at     timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX routine_exercise_day_idx ON public.routine_exercise (routine_day_id, position);

-- What a Cliente may see: their active Rutina and the 2 previous ones (CONTEXT.md). `rank` 1 = the active one
-- (or the latest one if none is active), 2 and 3 = the previous ones, newest first. Plantillas are never here.
CREATE VIEW public.customer_visible_routine AS
SELECT routine_id, customer_id, rank
FROM (
    SELECT r.id AS routine_id,
           r.customer_id,
           (row_number() OVER (PARTITION BY r.customer_id
                               ORDER BY r.archived_at DESC NULLS FIRST, r.created_at DESC, r.id))::integer AS rank
    FROM public.routine r
    WHERE r.customer_id IS NOT NULL
) ranked
WHERE rank <= 3;

-- "Asignar Rutina": archives the Cliente's active Rutina and creates a new active one, copying the Días and
-- Ejercicios of the Plantilla `template_id` (or empty when NULL). `name` defaults to the Plantilla's name
-- (or "Rutina"). Returns the new Rutina.
CREATE FUNCTION public.assign_routine(customer_id uuid, template_id uuid DEFAULT NULL, name text DEFAULT NULL)
RETURNS SETOF public.routine
LANGUAGE plpgsql VOLATILE AS $$
DECLARE
    v_template public.routine;
    v_new      public.routine;
    v_day      public.routine_day;
    v_new_day  uuid;
BEGIN
    -- One assignment at a time per Cliente (two concurrent ones would both find the same active Rutina).
    PERFORM pg_advisory_xact_lock(hashtextextended('assign_routine:' || assign_routine.customer_id::text, 0));

    IF NOT EXISTS (SELECT 1 FROM public.customer c WHERE c.id = assign_routine.customer_id) THEN
        RAISE EXCEPTION 'El Cliente no existe' USING ERRCODE = 'invalid_parameter_value';
    END IF;

    IF assign_routine.template_id IS NOT NULL THEN
        SELECT * INTO v_template FROM public.routine r
        WHERE r.id = assign_routine.template_id AND r.customer_id IS NULL;
        IF NOT FOUND THEN
            RAISE EXCEPTION 'La Plantilla de rutina no existe' USING ERRCODE = 'invalid_parameter_value';
        END IF;
    END IF;

    -- clock_timestamp(), not now(): several assignments in one transaction (tests) still get distinct times.
    UPDATE public.routine r SET archived_at = clock_timestamp()
    WHERE r.customer_id = assign_routine.customer_id AND r.archived_at IS NULL;

    INSERT INTO public.routine (customer_id, name, notes, created_at)
    VALUES (assign_routine.customer_id,
            COALESCE(NULLIF(trim(assign_routine.name), ''), v_template.name, 'Rutina'),
            v_template.notes,
            clock_timestamp())
    RETURNING * INTO v_new;

    FOR v_day IN
        SELECT * FROM public.routine_day d
        WHERE d.routine_id = assign_routine.template_id
        ORDER BY d.position, d.created_at, d.id
    LOOP
        INSERT INTO public.routine_day (routine_id, position, name)
        VALUES (v_new.id, v_day.position, v_day.name)
        RETURNING id INTO v_new_day;

        INSERT INTO public.routine_exercise (routine_day_id, position, name, sets, reps, load, rest, notes)
        SELECT v_new_day, e.position, e.name, e.sets, e.reps, e.load, e.rest, e.notes
        FROM public.routine_exercise e
        WHERE e.routine_day_id = v_day.id;
    END LOOP;

    RETURN NEXT v_new;
END;
$$;
