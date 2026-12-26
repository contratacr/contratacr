-- 800 (2026-12-23): notify_direct_message_recipient (migration 798) resolves names in its own schemas first.
-- Same function, same body: only its search_path gains pg_temp at the end, as the other SECURITY DEFINER functions have.
-- Undo: alter function public.notify_direct_message_recipient() set search_path = public, auth;
begin;
set local lock_timeout='5s';
alter function public.notify_direct_message_recipient() set search_path = public, auth, pg_temp;
commit;
