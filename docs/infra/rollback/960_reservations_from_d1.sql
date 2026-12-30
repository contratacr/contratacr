-- Undo 960 (docs/infra/reservas-primero-d1.md). First `first:reservations` in 0 and nothing of that part waiting in `sealed_writes` of the encrypted base: what waits there is sent with this function.
begin;
set local lock_timeout='5s';
drop function if exists public.dir_first_apply_reservation(text,uuid,jsonb,timestamptz);
notify pgrst,'reload schema';
commit;
