DROP FUNCTION public.remove_payment(uuid);
DROP FUNCTION public.register_payment(uuid, uuid, date, numeric);
DROP FUNCTION public.recalculate_payment_chain(uuid);
DROP FUNCTION public.lock_payment_chain(uuid);
DROP TABLE public.payment;
