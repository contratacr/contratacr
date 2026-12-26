-- 801 (2026-12-23): who follows whom is read by each account for itself.
--
-- Migration 148 let any visitor list every row of professional_follows (who follows which professional). The pages only
-- show the NUMBER of followers, and the server counts it with its own key (search, public profile, the copy of migration
-- 793). Following itself was retired from the screens; the rows that exist stay.
--
-- After this: a signed-in account reads the rows where it is the follower; nobody else reads rows. The "Followers view
-- professional activity" policy (migration 152) asks exactly that question, so it keeps working. Inserting and deleting
-- one's own follow is unchanged. SECURITY DEFINER functions and the service role are not affected.
--
-- Order: any. With the previous application the public profile shows 0 followers until the new one is live (it counted
-- with the visitor's key); nothing fails.
-- Undo: docs/infra/rollback/801_follows_read_by_their_account.sql
begin;
set local lock_timeout = '5s';

drop policy if exists "Follows are publicly viewable" on public.professional_follows;
drop policy if exists "Accounts view their own follows" on public.professional_follows;
create policy "Accounts view their own follows"
  on public.professional_follows for select
  to authenticated
  using (follower_id = (select auth.uid()));

commit;
