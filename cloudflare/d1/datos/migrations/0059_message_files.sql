-- Who may hear a voice note or open a file of Mensajes, from the copy of the chat (docs/infra/mensajes-do.md, section 19). Needs 0015 and 0029. `hear`: `off`, `compare`
-- (Supabase answers and what is different is counted) or `on`; only a person changes it, and it counts from the next request, without a deployment.
insert into message_object_state(k,v) values('hear','off');
