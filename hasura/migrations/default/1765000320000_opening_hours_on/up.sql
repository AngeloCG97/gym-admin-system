-- "Horario de una fecha": the Horario especial of that date replaces the Horario de atención of its weekday.
-- Reused by the Administrador's panel (Hoy en el Gimnasio), Clases (automatic cancellation) and the Cliente's app.
--
-- Rows (type `opening_hours_slot`), ordered by day and opens_at:
--   * open day: one row per range (`opens_at`/`closes_at`), `is_closed = false`;
--   * closed day: exactly one row with `opens_at`/`closes_at` NULL and `is_closed = true`;
--   * `special_day_id`/`special_day_name` are set on every row of a date with a Horario especial
--     (the name is the reason to show, e.g. "Feriado – Día de la Independencia").
--
-- `opening_hours_slot` is an always-empty view that only gives the functions a tracked return type
-- (Hasura requires SETOF <tracked table or view>).
CREATE VIEW public.opening_hours_slot AS
SELECT
    NULL::date     AS day,
    NULL::smallint AS weekday,
    NULL::time     AS opens_at,
    NULL::time     AS closes_at,
    NULL::uuid     AS special_day_id,
    NULL::text     AS special_day_name,
    NULL::boolean  AS is_closed
WHERE false;

COMMENT ON VIEW public.opening_hours_slot IS 'Tipo de retorno de opening_hours_on / opening_hours_between (siempre vacía).';

-- Every date from `from_day` to `to_day` (inclusive, at most 367 dates).
CREATE FUNCTION public.opening_hours_between(from_day date, to_day date)
RETURNS SETOF public.opening_hours_slot
LANGUAGE sql STABLE AS $$
  WITH days AS (
    SELECT d.day, extract(isodow FROM d.day)::smallint AS weekday,
           s.id AS special_day_id, s.name AS special_day_name
    FROM (
      SELECT from_day + i AS day FROM generate_series(0, LEAST(to_day - from_day, 366)) AS i
    ) AS d
    LEFT JOIN public.special_day s ON s.date = d.day
  ),
  ranges AS (
    -- A Horario especial uses its own ranges (none when it is closed) …
    SELECT d.day, d.weekday, r.opens_at, r.closes_at, d.special_day_id, d.special_day_name
    FROM days d JOIN public.special_day_range r ON r.special_day_id = d.special_day_id
    UNION ALL
    -- … any other date, the Horario de atención of its weekday.
    SELECT d.day, d.weekday, o.opens_at, o.closes_at, NULL, NULL
    FROM days d JOIN public.opening_hours o ON o.weekday = d.weekday
    WHERE d.special_day_id IS NULL
  )
  SELECT day, weekday, opens_at, closes_at, special_day_id, special_day_name, false FROM ranges
  UNION ALL
  SELECT d.day, d.weekday, NULL, NULL, d.special_day_id, d.special_day_name, true
  FROM days d
  WHERE NOT EXISTS (SELECT 1 FROM ranges r WHERE r.day = d.day)
  ORDER BY 1, 3
$$;

CREATE FUNCTION public.opening_hours_on(day date)
RETURNS SETOF public.opening_hours_slot
LANGUAGE sql STABLE AS $$
  SELECT * FROM public.opening_hours_between(opening_hours_on.day, opening_hours_on.day)
$$;
