-- Estado de pago (CONTEXT.md) de un Cliente en la fecha `p_today`:
--   due_on    Vencimiento (due_on del último Pago de la cadena = el mayor); NULL sin Pagos
--   days_left due_on - p_today (0 = "Vence hoy", 1 = "Vence mañana", -N = "Vencido hace N días"); NULL sin Pagos
--   status    up_to_date (days_left > 2) | due_soon (0..2) | overdue (< 0) | no_payments
-- Recibe la fecha para que las pruebas usen fechas fijas; la vista la llama con hoy en Costa Rica.
CREATE FUNCTION public.payment_status_on(p_customer_id uuid, p_today date)
RETURNS TABLE (due_on date, days_left integer, status text)
LANGUAGE sql STABLE AS $$
    SELECT d.due_on,
           d.due_on - p_today,
           CASE
               WHEN d.due_on IS NULL THEN 'no_payments'
               WHEN d.due_on - p_today < 0 THEN 'overdue'
               WHEN d.due_on - p_today <= 2 THEN 'due_soon'
               ELSE 'up_to_date'
           END
    FROM (SELECT max(p.due_on) AS due_on FROM public.payment p WHERE p.customer_id = p_customer_id) d;
$$;

-- Estado de pago de cada Cliente hoy (Costa Rica). Relación `customer.payment_status`.
CREATE VIEW public.customer_payment_status AS
SELECT c.id AS customer_id, s.due_on, s.days_left, s.status
FROM public.customer c
CROSS JOIN LATERAL public.payment_status_on(c.id, (now() AT TIME ZONE 'America/Costa_Rica')::date) s;

COMMENT ON VIEW public.customer_payment_status IS 'Estado de pago de cada Cliente hoy (Costa Rica).';
