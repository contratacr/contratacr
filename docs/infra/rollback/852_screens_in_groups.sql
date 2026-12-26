-- Undo 852 (docs/infra/eventos-en-grupo.md, section 8). First USAGE_SCREENS_D1_WRITE in 0 and deployed, and `screen_queue` empty: what is still
-- there could no longer be sent. No screen that was saved is touched.
begin;
set local lock_timeout='5s';
drop function if exists public.usage_screens_apply(jsonb,timestamptz);
notify pgrst,'reload schema';
commit;
