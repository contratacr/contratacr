-- Undo 931 (docs/infra/datos-de-contacto.md). First `mode` in `off` in the encrypted base. No contact is touched. What was pending is forgotten: applying 931 again leaves every request pending.
begin;
set local lock_timeout='5s';
drop trigger if exists contact_copy_request_new on public.projects;
drop trigger if exists contact_copy_request_edit on public.projects;
drop trigger if exists contact_copy_profile on public.profiles;
drop trigger if exists contact_copy_business_new on public.professionals;
drop trigger if exists contact_copy_business_edit on public.professionals;
drop function if exists public.contact_copy_note();
drop function if exists public.contact_copy_note_business();
drop function if exists public.contact_copy_take(jsonb,int);
drop function if exists public.contact_copy_page(uuid,int);
drop function if exists public.contact_copy_rows(uuid[]);
drop table if exists public.contact_copy_pending;
drop sequence if exists public.contact_copy_turn;
commit;
