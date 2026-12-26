-- Undo 837 (docs/infra/escrituras-d1.md), after that of 838 and before that of 832. First FOLLOWUPS_D1_WRITE off and deployed, and `pending_writes`
-- without anything of `seguimientos` in D1: what is still there could no longer reach this database. No contact is touched.
begin;
set local lock_timeout='5s';
drop function if exists public.area_apply(text[],jsonb,timestamptz);
drop function if exists public.apply_contact_followup_rows(jsonb,jsonb);
notify pgrst,'reload schema';
commit;
