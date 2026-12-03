-- Ocurrencias de las Clases: one row per date and Horario de clase from `from_day` to `to_day`
-- (inclusive, at most 93 dates: later ones are ignored). Reused by the Administrador's /clases/
-- (Próximas fechas), the panel (Clases de hoy) and the Cliente's app.
--
--   * `status` = 'scheduled' | 'cancelled'; `cancellation` = 'automatic' | 'manual' | NULL.
--   * Automatic (Clase cancelada automática): only on a date with a Horario especial, when the Gimnasio is
--     closed or no range of opening_hours_on(day) contains the whole Clase. `reason` = name of the
--     Horario especial.
--   * Manual: a class_cancellation row for (schedule, date); `reason` = its optional reason.
--   * Both: the automatic one wins (cancellation = 'automatic', reason = the Horario especial), the cause the
--     Clientes also see in the Horarios; the manual row is kept and applies again if the Horario especial
--     is deleted or changed.
--   * Without a Horario especial, a Clase outside the Horario de atención is a configuration error, not a
--     cancellation: it stays 'scheduled' with `outside_opening_hours = true` (the UI warns the Administrador).
--
-- `class_occurrence` is an always-empty view that only gives the function a tracked return type.
CREATE VIEW public.class_occurrence AS
SELECT
    NULL::date     AS day,
    NULL::smallint AS weekday,
    NULL::uuid     AS class_id,
    NULL::uuid     AS class_schedule_id,
    NULL::text     AS name,
    NULL::text     AS instructor,
    NULL::time     AS starts_at,
    NULL::time     AS ends_at,
    NULL::text     AS status,
    NULL::text     AS cancellation,
    NULL::text     AS reason,
    NULL::boolean  AS outside_opening_hours
WHERE false;

COMMENT ON VIEW public.class_occurrence IS 'Tipo de retorno de class_occurrences (siempre vacía).';

CREATE FUNCTION public.class_occurrences(from_day date, to_day date)
RETURNS SETOF public.class_occurrence
LANGUAGE sql STABLE AS $$
  WITH hours AS (
    SELECT * FROM public.opening_hours_between(
      class_occurrences.from_day, LEAST(class_occurrences.to_day, class_occurrences.from_day + 92)
    )
  ),
  days AS (
    -- One row per date, with its Horario especial (if any).
    SELECT DISTINCT ON (h.day) h.day, h.weekday, h.special_day_id, h.special_day_name
    FROM hours h
    ORDER BY h.day
  ),
  occurrences AS (
    SELECT d.day, d.weekday, c.id AS class_id, s.id AS class_schedule_id, c.name, c.instructor,
           s.starts_at, s.ends_at, d.special_day_id, d.special_day_name,
           EXISTS (
             SELECT 1 FROM hours h
             WHERE h.day = d.day AND NOT h.is_closed AND h.opens_at <= s.starts_at AND h.closes_at >= s.ends_at
           ) AS fits,
           m.id AS manual_id, m.reason AS manual_reason
    FROM days d
    JOIN public.class_schedule s ON s.weekday = d.weekday
    JOIN public.gym_class c ON c.id = s.class_id
    LEFT JOIN public.class_cancellation m ON m.class_schedule_id = s.id AND m.date = d.day
  ),
  classified AS (
    SELECT o.*, (o.special_day_id IS NOT NULL AND NOT o.fits) AS automatic
    FROM occurrences o
  )
  SELECT day, weekday, class_id, class_schedule_id, name, instructor, starts_at, ends_at,
         CASE WHEN automatic OR manual_id IS NOT NULL THEN 'cancelled' ELSE 'scheduled' END,
         CASE WHEN automatic THEN 'automatic' WHEN manual_id IS NOT NULL THEN 'manual' END,
         CASE WHEN automatic THEN special_day_name WHEN manual_id IS NOT NULL THEN manual_reason END,
         special_day_id IS NULL AND NOT fits
  FROM classified
  ORDER BY day, starts_at, name, class_schedule_id
$$;
