-- Undoes 986 (docs/infra/equipo-primero-d1.md). Before: `first:team` in 0 and nothing of `team` in `sealed_writes` of the encrypted base: what waits there is sent with this function.
begin;
set local lock_timeout='5s';
drop function if exists public.dir_first_apply_team(text,uuid,jsonb,timestamptz);
drop function if exists public.dir_team_second_step(uuid);
notify pgrst,'reload schema';
commit;
