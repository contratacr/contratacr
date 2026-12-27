-- What the object of an open conversation keeps, good for longer without reading Supabase again when the copy in D1 says the same (docs/infra/mensajes-do.md, section 23).
-- Needs 0029, 0038 and 0040. `renew`: `off`, `compare` (Supabase answers and what is different is counted) or `on`; only a person changes it, and it counts from the next request, without a deployment.
insert into message_object_state(k,v) values('renew','off');
