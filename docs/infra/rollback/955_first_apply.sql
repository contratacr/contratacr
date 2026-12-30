-- Undo 955 (docs/infra/negocio-primero-d1.md). First both switches in 0 and nothing waiting in `sealed_writes` of the encrypted base: what waits there is sent with this function.
begin;
set local lock_timeout='5s';
drop function if exists public.dir_first_apply(text,uuid,jsonb,timestamptz);
notify pgrst,'reload schema';
commit;
