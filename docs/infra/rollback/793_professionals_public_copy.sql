-- Undo 793 (docs/infra/profesionales-d1.md). First set PROFESSIONALS_D1_READ and PROFESSIONALS_D1_SYNC to 0 and deploy.
begin;
set local lock_timeout='5s';
do $$ declare t text;f text;begin
 foreach t in array array['professionals','profiles','reviews','professional_follows','professional_slug_aliases','professional_cv_files','professional_offers','job_posts','dir_place_legacy_links','cv_documents','moderation_holds'] loop
  execute format('drop trigger if exists prof_sync_note on public.%I',t);
 end loop;
 foreach f in array array['prof_sync_changes(bigint[],integer)','prof_sync_list(uuid,integer)','prof_sync_rows(uuid[])','prof_sync_export(uuid[])','prof_sync_public(uuid[])','prof_sync_note_professional()',
  'prof_sync_note_account()','prof_sync_note_child()','prof_sync_note_cv()','prof_sync_note_hold()','prof_sync_base(text)','prof_sync_active()'] loop
  execute 'drop function if exists public.'||f;
 end loop;
end $$;
drop table if exists public.prof_sync_log,public.prof_sync_state;
notify pgrst,'reload schema';
commit;
