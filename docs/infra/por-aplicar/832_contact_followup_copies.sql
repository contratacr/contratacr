-- 832 (2026-12-25): one more area of the private copy, `seguimientos` (docs/infra/seguimientos-d1.md). Needs 814; independent of 815 to 831.
--  contact_followup_rows: whom each person contacted and whether they are asked about it. `visitor_hash` is only there while no account has the
--  contact, and the names only while the question is open: nothing else shows them. The table has no telephone, and none is sent.
-- What decides a write (answering, a review, whether a professional replies) keeps reading the table itself.
-- No table changes, and nothing changes for the current readers or for the areas already copied. Service role only.
-- It waits here until it is applied; then it moves to supabase/migrations. Undo: docs/infra/rollback/832_contact_followup_copies.sql (before that of 814).
begin;
set local lock_timeout='5s';

create view public.contact_followup_rows with(security_invoker=true) as
 select f.id,f.professional_id,f.client_id,case when f.client_id is null then f.anonymous_token_hash end visitor_hash,
  case when x.open then f.professional_name end professional_name,case when x.open then f.service_name end service_name,f.contact_method,f.status,f.contacted_at,f.follow_up_at
 from public.whatsapp_contact_followups f cross join lateral(select f.status in('contacted','hire_intent') open) x;
revoke all on public.contact_followup_rows from public,anon,authenticated,service_role;
grant select on public.contact_followup_rows to service_role;

insert into public.area_sync_tables(tbl,area,keys) values('contact_followup_rows','seguimientos','{id}');
insert into public.area_sync_state(area) values('seguimientos');

create trigger area_sync_followup_insert after insert on public.whatsapp_contact_followups referencing new table as changed for each statement execute function public.area_sync_note_view('contact_followup_rows','id');
create trigger area_sync_followup_update after update on public.whatsapp_contact_followups for each row when(
 (old.professional_id,old.client_id,old.anonymous_token_hash,old.professional_name,old.service_name,old.contact_method,old.status,old.contacted_at,old.follow_up_at)
 is distinct from (new.professional_id,new.client_id,new.anonymous_token_hash,new.professional_name,new.service_name,new.contact_method,new.status,new.contacted_at,new.follow_up_at))
 execute function public.area_sync_note_view('contact_followup_rows','id');
create trigger area_sync_followup_delete after delete on public.whatsapp_contact_followups referencing old table as changed for each statement execute function public.area_sync_note_view('contact_followup_rows','id');
notify pgrst,'reload schema';
commit;
