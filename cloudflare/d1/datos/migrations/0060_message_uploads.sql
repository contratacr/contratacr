-- Who may upload a file or a voice note to a conversation of Mensajes, from the copy of the chat (docs/infra/mensajes-do.md, section 20). Needs 0015, 0029 and 0040.
-- `upload`: `off`, `compare` (Supabase answers and what is different is counted) or `on`; only a person changes it, and it counts from the next request, without a deployment.
insert into message_object_state(k,v) values('upload','off');
