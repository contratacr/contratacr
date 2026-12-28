-- 941 (2026-12-27): the photos and the answers of a request are read only through the site (its owner and professionals), not with the session of an
-- account. Needs 175 and 650; independent of 845 to 940.
--  * No screen, hook or route reads those two columns with the session: they come from the service (src/lib/projects/proposals-server.ts,
--    /api/projects), which looks at who asks. The other columns of 175 and 650 stay as they were.
-- Order: at any time, before or after the code. No row changes. Undo: docs/infra/rollback/941_request_details.sql.
begin;
set local lock_timeout='5s';
-- The list of 175 and 650 again, without the two.
revoke select on public.projects from public,anon,authenticated;
grant select(id,client_id,category_id,title,description,provincia_id,canton_id,budget_min,budget_max,timeline,status,created_at,updated_at,work_done_at,completed_at,
 accepted_professional_id,client_identity_status,archived_by_client,for_someone_else,beneficiary_is_minor,contact_mode,target_professional_id,chosen_at) on public.projects to authenticated;
do $$ begin
 if has_column_privilege('authenticated','public.projects','photo_urls','select') or has_column_privilege('authenticated','public.projects','guided_answers','select')
  or has_column_privilege('anon','public.projects','photo_urls','select') or has_column_privilege('anon','public.projects','guided_answers','select') then
  raise exception '941: the two columns are still granted';
 end if;
end $$;
commit;
notify pgrst,'reload schema';
