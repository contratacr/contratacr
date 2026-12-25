-- Undo 832 (docs/infra/seguimientos-d1.md), before the undo of 814. First FOLLOWUPS_D1_READ and FOLLOWUPS_D1_SYNC off and deployed. No contact is touched.
begin;
set local lock_timeout='5s';
drop trigger if exists area_sync_followup_insert on public.whatsapp_contact_followups;
drop trigger if exists area_sync_followup_update on public.whatsapp_contact_followups;
drop trigger if exists area_sync_followup_delete on public.whatsapp_contact_followups;
delete from public.area_sync_log where area='seguimientos';
delete from public.area_sync_tables where area='seguimientos';
delete from public.area_sync_state where area='seguimientos';
drop view if exists public.contact_followup_rows;
notify pgrst,'reload schema';
commit;
