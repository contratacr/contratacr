-- Direct messages in Durable Objects, in shadow (docs/infra/mensajes-do.md). PRIVATE, read only by the server. No text of a message is here.
-- message_objects: which conversations have an object, and whose they are, so that an account that is deleted finds them. `mode`: a person sets it for one
-- conversation. message_object_state: `scope` is `off`, `chosen` (only those with mode `shadow`) or `all` (but those with mode `off`); only a person changes
-- it. A change of either raises its `round`, and an object of an earlier round starts again from zero: what was sent during a pause is not a difference.
create table message_objects(conversation_id text primary key,mode text check(mode in('shadow','off')),round integer not null default 0,client_id text,professional_profile_id text) without rowid;
create index message_objects_client on message_objects(client_id);
create index message_objects_professional on message_objects(professional_profile_id);
create table message_object_state(k text primary key,v text not null) without rowid;
insert into message_object_state(k,v) values('scope','off'),('round','1');
create trigger message_objects_round after update of mode on message_objects when new.mode is not old.mode begin update message_objects set round=round+1 where conversation_id=new.conversation_id; end;
create trigger message_object_state_round after update of v on message_object_state when new.k='scope' and new.v<>old.v begin update message_object_state set v=cast(v as integer)+1 where k='round'; end;
-- How it goes: a count per day, and each difference with where to look.
create table message_shadow(day text not null,what text not null,n integer not null,primary key(day,what)) without rowid;
create table message_shadow_differences(id integer primary key,at integer not null,conversation_id text not null,message_id text,what text not null);
create index message_shadow_differences_conversation on message_shadow_differences(conversation_id);
