-- Rollback of supabase/migrations/781_professional_contact_columns.sql: the reads and review writes of migration 780.
-- Order for 781: 1) publish the application, 2) wait until open tabs have reloaded (one day), 3) apply 781.
-- If a panel stops loading after 781, run this file; the new application works with and without 781.
begin;
set local lock_timeout = '5s';

grant select on table public.professionals to authenticated;
grant select (whatsapp, call_phone) on table public.professionals to anon;
grant insert (professional_id, client_id, rating, comment, job_title, whatsapp_contact_id, client_name_snapshot,
  client_email_snapshot, created_source_host, created_app_environment, created_supabase_project_ref)
  on table public.reviews to authenticated;
grant update (rating, comment, edited_at) on table public.reviews to authenticated;

notify pgrst, 'reload schema';
commit;
