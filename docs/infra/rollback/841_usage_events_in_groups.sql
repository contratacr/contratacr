-- Undo 841 (docs/infra/eventos-en-grupo.md). First USAGE_EVENTS_D1_WRITE in 0 and deployed, and `event_queue` empty: what is still there
-- could no longer be sent. No event that was saved is touched.
begin;
set local lock_timeout='5s';
drop function if exists public.usage_events_apply(jsonb,jsonb,timestamptz);
notify pgrst,'reload schema';
commit;
