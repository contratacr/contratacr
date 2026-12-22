-- Column permissions for the contact fields of professional profiles, and reviews written by the server only.
--
-- Rule: whatsapp, call_phone and contact_email are read by the server, which applies the contact rules and the hourly
-- limit (/api/contact/reveal, /api/contact/whatsapp-link); the owner reads their own row with get_my_professional()
-- (migration 780). The internal notes of the verification and moderation teams are not part of the public profile.
-- Reviews are sent through /api/reviews.
--
-- Apply AFTER the application version that reads these fields on the server is live (see docs/infra/rollback).
-- Rollback: docs/infra/rollback/781_professional_contact_columns.sql
begin;
set local lock_timeout = '5s';
set local statement_timeout = '60s';

do $$
declare
  v_columns text;
begin
  select string_agg(quote_ident(column_name), ', ' order by ordinal_position)
    into v_columns
    from information_schema.columns
   where table_schema = 'public'
     and table_name = 'professionals'
     and column_name not in ('whatsapp', 'call_phone', 'contact_email', 'banned_reason', 'verification_reason', 'id_document_note');
  revoke select on table public.professionals from public, authenticated;
  execute format('grant select (%s) on table public.professionals to authenticated', v_columns);
end $$;
revoke select (whatsapp, call_phone, contact_email, banned_reason, verification_reason, id_document_note)
  on table public.professionals from anon;

revoke insert, update on table public.reviews from anon, authenticated;

do $$
begin
  if has_column_privilege('anon', 'public.professionals', 'whatsapp', 'SELECT')
    or has_column_privilege('authenticated', 'public.professionals', 'whatsapp', 'SELECT')
    or has_any_column_privilege('authenticated', 'public.reviews', 'INSERT')
    or not has_column_privilege('anon', 'public.professionals', 'slug', 'SELECT') then
    raise exception 'Unexpected effective permissions; nothing was changed.';
  end if;
end $$;

notify pgrst, 'reload schema';
commit;
