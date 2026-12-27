-- A conversation with something new is opened from the copy of the chat (docs/infra/mensajes-do.md, section 18). Needs 0029, 0037, 0040 and 0046. `open`: `off`, `compare`
-- (Supabase answers and what is different is counted) or `on`; only a person changes it, and it counts from the next request, without a deployment.
insert into message_object_state(k,v) values('open','off');
