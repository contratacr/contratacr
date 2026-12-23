-- Rollback of supabase/migrations/790_lean_log_and_directory_indexes.sql: the indexes as they were. Run by hand, only if a
-- screen or an import becomes slow. Takes about 1 s with production's rows and gives back the ~40 MB the migration saved.
begin;
set local lock_timeout='15s';
create index if not exists dir_field_provenance_place on public.dir_field_provenance(place_id,field,id desc);
create index if not exists dir_field_provenance_ref on public.dir_field_provenance(source_id,source_ref) where source_ref is not null;
create index if not exists app_journey_recent on public.app_journey_events(created_at desc,event_id desc);
create index if not exists app_journey_visitor on public.app_journey_events(visitor_hash,created_at desc);
create index if not exists app_journey_account on public.app_journey_events(viewer_user_id,created_at desc);
create index if not exists interaction_events_visitor_idx on public.interaction_events(visitor_hash,created_at desc);
create index if not exists availability_slots_pro_date_idx on public.availability_slots(professional_id,slot_date);
create index if not exists availability_slots_location_idx on public.availability_slots(professional_id,location_id);
create index if not exists user_action_audit_action_idx on public.user_action_audit(action,created_at desc);
create index if not exists user_action_audit_owner_idx on public.user_action_audit(entity_owner_user_id,created_at desc);
create index if not exists user_action_audit_actor_idx on public.user_action_audit(actor_user_id,created_at desc);
create index if not exists user_action_audit_entity_idx on public.user_action_audit(entity_table,entity_id,created_at desc);
drop index if exists public.dir_field_provenance_place_id,public.dir_field_provenance_name_ref,public.app_journey_created,public.app_journey_viewer,public.user_action_audit_action,public.user_action_audit_owner,public.user_action_audit_actor;
commit;
