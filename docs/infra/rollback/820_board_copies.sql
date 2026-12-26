-- Undo 820 (docs/infra/tableros-d1.md), before the undo of 814. First BOARDS_D1_READ and BOARDS_D1_SYNC off and deployed. No publication is touched.
begin;
set local lock_timeout='5s';
do $$ declare t text;begin
 foreach t in array array['job_posts','professional_offers','projects'] loop
  execute format('drop trigger if exists area_sync_board_insert on public.%1$I;drop trigger if exists area_sync_board_update on public.%1$I;drop trigger if exists area_sync_board_delete on public.%1$I',t);end loop;
 foreach t in array array['professionals','profiles','employer_profiles','moderation_holds'] loop execute format('drop trigger if exists area_sync_board on public.%I',t);end loop;
end $$;
drop function if exists public.area_sync_note_board();
delete from public.area_sync_log where area='tableros';
delete from public.area_sync_tables where area='tableros';
delete from public.area_sync_state where area='tableros';
drop view if exists public.board_jobs;
drop view if exists public.board_offers;
drop view if exists public.board_requests;
notify pgrst,'reload schema';
commit;
