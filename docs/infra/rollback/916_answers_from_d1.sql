-- Undo 916 (docs/infra/lo-del-dueno-primero-d1.md, section 9). First, in D1, `answers` of `preguntas` in 0 and `pending_writes` without any `dir_answers`: what is still there could no longer reach
-- this database. No question or answer is touched.
begin;
set local lock_timeout='5s';
drop function if exists public.apply_dir_answers(jsonb,jsonb);
notify pgrst,'reload schema';
commit;
