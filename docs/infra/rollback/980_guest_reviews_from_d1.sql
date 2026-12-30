-- Undo 980 (docs/infra/resenas-sin-cuenta-primero-d1.md). First `first:guests` in 0 and nothing of that part waiting in `sealed_writes` of the encrypted base: what waits there is sent with this function.
begin;
set local lock_timeout='5s';
drop function if exists public.dir_first_apply_guest(text,uuid,jsonb,timestamptz);
drop function if exists public.dir_guest_review_facts(uuid,text);
notify pgrst,'reload schema';
commit;
