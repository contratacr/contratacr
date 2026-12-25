-- Undo 838 (docs/infra/escrituras-d1.md), before that of 837. First REVIEW_VOTES_D1_WRITE off and deployed, and `pending_writes` without anything of
-- `votos` in D1: what is still there could no longer reach this database. No vote or reaction is touched.
begin;
set local lock_timeout='5s';
drop function if exists public.apply_pro_review_votes(jsonb,jsonb);
drop function if exists public.apply_review_reactions(jsonb,jsonb);
drop function if exists public.review_marks_today(uuid);
drop function if exists public.review_mark_refused(text,text);
notify pgrst,'reload schema';
commit;
