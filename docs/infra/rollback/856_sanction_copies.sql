-- Undo 856 (docs/infra/sanciones-d1.md), before that of 848. First SANCTIONS_D1_READ and SANCTIONS_D1_SYNC in 0 and deployed. No sanction is touched.
begin;
set local lock_timeout='5s';
do $$ begin
 perform set_config('lock_timeout','300ms',true);
 for i in 1..40 loop
  begin
   drop function if exists public.area_sync_note_sanction() cascade;
   exit;
  exception when lock_not_available then
   if i=40 then raise;end if;
  end;
  perform pg_sleep(0.1+random()*0.2);
 end loop;
 perform set_config('lock_timeout','5s',true);
end $$;
delete from public.area_sync_log where area='sanciones';
delete from public.area_sync_tables where area='sanciones';
delete from public.area_sync_state where area='sanciones';
drop view if exists public.sanctioned_accounts,public.held_content;
notify pgrst,'reload schema';
commit;
