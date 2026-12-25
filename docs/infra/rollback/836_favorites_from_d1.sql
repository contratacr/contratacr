-- Undo 836 (docs/infra/escrituras-d1.md), before the undo of 831. First FAVORITES_D1_WRITE off and deployed, and `pending_writes` empty in D1:
-- what is still there could no longer reach this database. No favourite is touched.
begin;
set local lock_timeout='5s';
drop function if exists public.favorites_apply(jsonb,timestamptz);
notify pgrst,'reload schema';
commit;
