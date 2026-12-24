-- Rollback of supabase/migrations/801_follows_read_by_their_account.sql: the read policy of migration 148.
begin;
set local lock_timeout = '5s';

drop policy if exists "Accounts view their own follows" on public.professional_follows;
drop policy if exists "Follows are publicly viewable" on public.professional_follows;
create policy "Follows are publicly viewable"
  on public.professional_follows for select using (true);

commit;
