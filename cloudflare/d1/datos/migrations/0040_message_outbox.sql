-- A text message is saved first in the object of its conversation (docs/infra/mensajes-do.md, section 12). Needs 0029. `write`: `off`, `chosen` (only the
-- conversations with `writes` 1) or `all` (except those with 0); only a person changes it. `off` counts from the next message, without a deployment.
alter table message_objects add column writes integer check(writes in(0,1));
insert into message_object_state(k,v) values('write','off');
-- The conversations whose object may have something that Supabase does not have yet, noted BEFORE it is given to the object. Never a text or a person. Without a
-- row there is nothing waiting; `waits` 0 means that only something that Supabase refused is left, to be told to whoever wrote it. `v` changes with each message: whoever saw the object empty only takes away the note that they saw.
create table message_outbox(conversation_id text primary key,v text not null,at integer not null,waits integer not null default 1 check(waits in(0,1)),tries integer not null default 0,next integer not null) without rowid;
create index message_outbox_next on message_outbox(waits,next);
