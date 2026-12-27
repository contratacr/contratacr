-- Undo 924 (docs/infra/visitas-en-grupo.md). First `mode` in `off` in D1 and `visit_queue` empty: what is still there could no longer be sent. No counted visit is touched.
begin;
set local lock_timeout='5s';
drop function if exists public.visits_apply(jsonb,timestamptz,boolean);
notify pgrst,'reload schema';
commit;
