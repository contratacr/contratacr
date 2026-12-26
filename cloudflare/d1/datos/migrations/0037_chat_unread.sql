-- The number of unread direct messages, from the copy of `chat` (docs/infra/sin-leer-d1.md). PRIVATE. Needs 0015.
-- `scope`: `off` or `all`; only a person changes it, and `off` goes back to Supabase at once, without a deployment.
create table chat_unread_state(k text primary key,v text not null) without rowid;
insert into chat_unread_state(k,v) values('scope','off');
-- Whose conversations are being changed in Supabase right now, noted BEFORE the change: until the copy has it, Supabase answers that person.
-- A row lives seconds; one that is left behind stops counting when a copy that began a minute after it has finished.
create table chat_unread_marks(person text not null,token text not null,at integer not null,primary key(person,token)) without rowid;
