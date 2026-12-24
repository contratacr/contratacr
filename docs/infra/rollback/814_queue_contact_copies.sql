-- Undo 814 (docs/infra/colas-d1.md, contactos-d1.md). First set QUEUES_D1_READ, QUEUES_D1_SYNC, CONTACTS_D1_READ and CONTACTS_D1_SYNC to 0 and deploy. It goes before the undo of 813.
begin;
set local lock_timeout='5s';
do $$ declare t text;f text;begin
 foreach t in array array['dir_reports','dir_review_flags','dir_place_media_flags','dir_qa_flags','dir_reviews','dir_questions','dir_answers','dir_events','dir_place_media','dir_brands','dir_place_brands','dir_moderation_log','dir_place_actions',
  'dir_reservations','dir_reservation_settings','dir_place_threads','dir_place_thread_messages'] loop
  foreach f in array array['insert','update','delete'] loop execute format('drop trigger if exists area_sync_queue_%s on public.%I',f,t);end loop;
 end loop;
end $$;
drop trigger if exists area_sync_queue_customer on public.profiles;
drop function if exists public.area_sync_note_view();
drop function if exists public.area_sync_note_customer();
delete from public.area_sync_log where area in('colas','contactos');
delete from public.area_sync_state where area in('colas','contactos');
delete from public.area_sync_tables where area in('colas','contactos');
drop view if exists public.dir_open_reports,public.dir_open_review_flags,public.dir_open_photo_flags,public.dir_open_qa_flags,public.dir_review_decisions,public.dir_question_details,public.dir_answer_details,
 public.dir_event_details,public.dir_photo_details,public.dir_brand_details,public.dir_place_brand_sources,public.dir_place_requests,public.dir_reservation_book,public.dir_reservation_revisions,public.dir_place_inbox;
drop index if exists public.dir_place_actions_owner_create;
notify pgrst,'reload schema';
commit;
