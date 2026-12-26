-- Undo 847 (docs/infra/tareas-con-una-pregunta.md). Better with `scope` in `off` first (base `datos`): otherwise the jobs still do everything, after a
-- question every minute that is not answered. Before the undo of 813.
begin;
set local lock_timeout='5s';
drop function if exists public.cron_pending(text[],boolean,boolean,text[]);
notify pgrst,'reload schema';
commit;
