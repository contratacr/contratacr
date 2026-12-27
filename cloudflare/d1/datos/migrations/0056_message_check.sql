-- Whose a conversation is, and which message is changed, read from the copy of the chat before somebody writes (docs/infra/mensajes-do.md, section 16). Needs 0029 and
-- 0040. `check`: `off`, `compare` (Supabase answers and what is different is counted) or `on`; only a person changes it, and it counts from the next request, without a deployment.
insert into message_object_state(k,v) values('check','off');
