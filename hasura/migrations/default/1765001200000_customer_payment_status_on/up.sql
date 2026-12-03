-- Estado de pago de cada Cliente en la fecha `p_today` (misma forma que la vista customer_payment_status, que usa hoy
-- en Costa Rica). Lo usa el trabajo de Notificaciones de la mañana (T13: Por vencer / Vence hoy) con hoy o con una
-- fecha fija en las pruebas. Sin permisos para ningún rol: solo Hapi (admin secret).
CREATE FUNCTION public.customer_payment_status_on(p_today date)
RETURNS SETOF public.customer_payment_status
LANGUAGE sql STABLE AS $$
    SELECT c.id, s.due_on, s.days_left, s.status
    FROM public.customer c
    CROSS JOIN LATERAL public.payment_status_on(c.id, p_today) s
$$;
