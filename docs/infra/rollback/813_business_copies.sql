-- Undo 813 (docs/infra/negocio-d1.md, preguntas-d1.md). First set BUSINESS_D1_READ, BUSINESS_D1_SYNC, QUESTIONS_D1_READ and
-- QUESTIONS_D1_SYNC to 0 and deploy. It goes before the undo of 812.
-- The sections, managers and photos keep the columns that 813 added to what is copied: the deployed code expects them, and without them
-- those copies would stop. The undo of 809 and 812 removes them with everything else. Without area_sync_pending the deployed code asks
-- for each area again.
begin;
set local lock_timeout='5s';
do $$ declare t text;f text;begin
 for t in select tbl from public.area_sync_tables where area in('negocio','preguntas') and tbl<>'dir_place_details' loop
  foreach f in array array['insert','update','delete'] loop execute format('drop trigger if exists area_sync_note_%s on public.%I',f,t);end loop;
 end loop;
 foreach t in array array['dir_places','dir_place_hours','dir_field_provenance'] loop
  foreach f in array array['insert','update','delete'] loop execute format('drop trigger if exists area_sync_place_%s on public.%I',f,t);end loop;
 end loop;
end $$;
drop function if exists public.area_sync_note_place();
drop function if exists public.area_sync_pending(text[]);
delete from public.area_sync_log where area in('negocio','preguntas');
delete from public.area_sync_state where area in('negocio','preguntas');
delete from public.area_sync_tables where area in('negocio','preguntas');
drop view if exists public.dir_place_details;
notify pgrst,'reload schema';
commit;
