-- Undo 846 (docs/infra/sesion-en-d1.md), before those of 843, 814, 813 and 808. First SESSIONS_D1_READ and SESSIONS_D1_SYNC in 0 and deployed: until
-- then the copy only stops being up to date and Supabase answers. No account, session or second factor is touched.
begin;
set local lock_timeout='5s';
-- The function takes its ten triggers with it: only its owner is needed, not that of the tables of the accounts. As in 846, nobody waits for it.
do $$ begin
 perform set_config('lock_timeout','300ms',true);
 for i in 1..40 loop
  begin
   drop function if exists public.area_sync_note_session() cascade;
   exit;
  exception when lock_not_available then
   if i=40 then raise;end if;
  end;
  perform pg_sleep(0.1+random()*0.2);
 end loop;
 perform set_config('lock_timeout','5s',true);
end $$;
delete from public.area_sync_log where area='sesiones';
delete from public.area_sync_tables where area='sesiones';
delete from public.area_sync_state where area='sesiones';
drop view if exists public.session_rows;
drop view if exists public.session_accounts;
notify pgrst,'reload schema';
commit;
