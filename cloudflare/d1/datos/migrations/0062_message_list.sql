-- The list of Mensajes and the unread number with what waits in the objects of the conversations, and taking away a message that was refused (docs/infra/mensajes-do.md, section 22).
-- Needs 0029, 0040 and 0046. `list`: `off`, `compare` (Supabase answers and what is different is counted) or `on`; only a person changes it, and it counts from the next request, without a deployment.
insert into message_object_state(k,v) values('list','off');
