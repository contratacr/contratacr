-- 942 (2026-12-27): a request is written only by the site, with the service key, as proposals are since 650. Needs 010, 011 and 175; independent of 845 to 941.
--  * Every rule of a request (what it needs, its states, who was chosen) lives in /api/projects and /api/projects/proposals, which look at the account first.
--  * Reading stays as it was: an account reads its own with the policies of 010 and 650. The rules of the moderation (261) go on for the service too.
-- Order: AFTER the code that publishes with the service (the commit that brings this file) is live in every Worker of that environment. Before that, publishing
-- a request would stop. That code works the same before and after this file. The phone apps open the site: they need no new version.
-- No row changes. Undo: docs/infra/rollback/942_requests_by_the_site.sql (first this, if an older version of the site has to come back).
begin;
set local lock_timeout='5s';
drop policy if exists "Clients can insert projects" on public.projects;
drop policy if exists "Clients can update their projects" on public.projects;
revoke insert,update,delete,truncate,references,trigger on public.projects from anon,authenticated;
grant select,insert,update,delete on public.projects to service_role;
do $$ declare who text; what text; begin
 foreach who in array array['anon','authenticated'] loop
  foreach what in array array['insert','update','references'] loop
   if has_any_column_privilege(who,'public.projects',what) then raise exception '942: % still has % on projects',who,what; end if;
  end loop;
  if has_table_privilege(who,'public.projects','delete') then raise exception '942: % still has delete on projects',who; end if;
 end loop;
end $$;
commit;
notify pgrst,'reload schema';
