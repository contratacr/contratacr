-- Undo 908: the site goes on by itself, step by step. No block and no conversation is touched.
begin;
set local lock_timeout='5s';
drop function if exists public.remove_user_block(uuid,uuid,uuid);
notify pgrst,'reload schema';
commit;
