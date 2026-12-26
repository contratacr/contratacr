-- Undo 855 (docs/infra/solicitudes-d1.md, section 12), before that of 837 and of 826. First REQUESTS_D1_WRITE in 0 and deployed, and `pending_writes`
-- without anything of `solicitudes` in D1: what is still there could no longer reach this database. No request nor proposal is touched.
begin;
set local lock_timeout='5s';
drop function if exists public.apply_proposals(jsonb,jsonb);
drop function if exists public.apply_projects(jsonb,jsonb);
notify pgrst,'reload schema';
commit;
