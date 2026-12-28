-- Undo 932 (docs/infra/datos-de-contacto.md), before undoing 931. First every `mode:...` in `off` in the encrypted base; requests go on with 931. No contact is touched.
-- What was pending is forgotten: applying 932 again leaves everything pending.
begin;
set local lock_timeout='5s';
drop trigger if exists contact_copy_job_new on public.job_posts;
drop trigger if exists contact_copy_job_edit on public.job_posts;
drop trigger if exists contact_copy_offer_new on public.professional_offers;
drop trigger if exists contact_copy_offer_edit on public.professional_offers;
drop trigger if exists contact_copy_account_new on public.profiles;
drop trigger if exists contact_copy_account_edit on public.profiles;
drop trigger if exists contact_copy_professional_new on public.professionals;
drop trigger if exists contact_copy_professional_edit on public.professionals;
drop function if exists public.contact_copy_mark();
drop function if exists public.contact_copy_take_kinds(text[],jsonb,int);
drop function if exists public.contact_copy_page_kind(text,uuid,int);
drop function if exists public.contact_copy_rows_of(text,uuid[]);
drop table if exists public.contact_copy_marks;
commit;
