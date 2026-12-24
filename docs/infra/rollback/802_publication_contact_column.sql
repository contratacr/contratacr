-- Rollback of docs/infra/por-aplicar/802_publication_contact_column.sql: the table-level reads these tables had.
-- Order for 802: 1) publish the application, 2) wait until open tabs have reloaded (one day), 3) apply 802.
-- If a list of jobs or promotions stops loading after 802, run this file; the application works with and without 802.
begin;
set local lock_timeout = '5s';

grant select on table public.job_posts, public.professional_offers to anon, authenticated;

notify pgrst, 'reload schema';
commit;
