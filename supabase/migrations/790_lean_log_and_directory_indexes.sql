-- 790 (infra, 2026-12-23, docs/infra/directory-lean.md «Segunda reducción»): indexes only, no row changes.
-- Each index is dropped because no query of src/, scripts/ or a SQL function can use it, or replaced by a smaller one that
-- serves the same queries. Sizes are production's, from the read-only audit of 2026-12-23. The replacement is created BEFORE
-- the old one goes. Undo: the CREATE INDEX lines in docs/infra/directory-lean.md. Idempotent.
begin;
set local lock_timeout='15s';

-- dir_field_provenance (24 MB of indexes for 219,000 rows). Every reader filters by place_id (dir_place_public,
-- dir_place_hours_source, dir_field_independent, dir_import_field_is_ours, dir_listed_email_eligible) and a place has about
-- 7 rows: sorting them costs nothing, and without the unique id in the key the repeated place_id is stored once.
create index if not exists dir_field_provenance_place_id on public.dir_field_provenance(place_id);
drop index if exists public.dir_field_provenance_place;
-- source_ref is only searched with field='name' (dir_import_ref_place, backfill-*, osm-*): one entry per place, not one per field.
create index if not exists dir_field_provenance_name_ref on public.dir_field_provenance(source_id,source_ref)
 where field='name' and source_ref is not null;
drop index if exists public.dir_field_provenance_ref;

-- app_journey_events. Read only by admin_activity_journey: a created_at range; its actor filter is
-- (viewer_user_id::text=… or visitor_hash=…), which no index can serve. The account index is for the foreign key
-- (deleting an account) and only needs the rows that have an account.
create index if not exists app_journey_created on public.app_journey_events(created_at);
drop index if exists public.app_journey_recent;
drop index if exists public.app_journey_visitor;
create index if not exists app_journey_viewer on public.app_journey_events(viewer_user_id) where viewer_user_id is not null;
drop index if exists public.app_journey_account;

-- interaction_events: visitor_hash is selected and counted, never searched.
drop index if exists public.interaction_events_visitor_idx;

-- availability_slots: (professional_id,slot_date) is the start of the unique index
-- (professional_id,slot_date,slot_time,coalesce(location_id,'')), which also serves the foreign key; location_id has no reader.
drop index if exists public.availability_slots_pro_date_idx;
drop index if exists public.availability_slots_location_idx;

-- user_action_audit. Readers: /api/admin/users/[id]/datos (owner + action), convert-to-job (action + entity_id, a handful of
-- rows per action), finalize_account_deletion (reads the whole table anyway), and the two foreign keys to profiles.
create index if not exists user_action_audit_action on public.user_action_audit(action);
drop index if exists public.user_action_audit_action_idx;
create index if not exists user_action_audit_owner on public.user_action_audit(entity_owner_user_id) where entity_owner_user_id is not null;
drop index if exists public.user_action_audit_owner_idx;
create index if not exists user_action_audit_actor on public.user_action_audit(actor_user_id) where actor_user_id is not null;
drop index if exists public.user_action_audit_actor_idx;
drop index if exists public.user_action_audit_entity_idx;
commit;
