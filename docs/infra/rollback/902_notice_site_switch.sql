-- Undo 902 (docs/infra/avisos-del-sitio.md), before that of 857. Each group stays as it was: turn them off first if that is what is wanted.
begin;
set local lock_timeout='5s';
drop function if exists public.notice_site_set(text,boolean);
notify pgrst,'reload schema';
commit;
