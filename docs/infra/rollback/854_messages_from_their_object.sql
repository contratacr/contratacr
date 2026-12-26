-- Undo 854 (docs/infra/mensajes-do.md, section 12). First `write` in `off` in D1, `select count(*) from message_outbox` in 0, and MENSAJES_DO_WRITE in 0 and
-- deployed. No message is touched.
begin;
set local lock_timeout='5s';
drop function if exists public.save_messages_from_object(uuid,jsonb);
notify pgrst,'reload schema';
commit;
