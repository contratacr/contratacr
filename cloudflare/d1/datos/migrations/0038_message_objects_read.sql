-- An open conversation is read again from its object (docs/infra/mensajes-do.md, section 11). PRIVATE. Needs 0029. No text of a message is here.
-- `read` in message_object_state: `off`, `chosen` (only those with `reads` 1) or `all` (but those with `reads` 0); only a person changes it, and `off`
-- goes back to Supabase at once, without a deployment.
-- `read_round`: what an object keeps from an earlier one is never given. `read_hold`: until then Supabase answers. Both change BEFORE something that
-- reaches several conversations is written (a block between two people, the read receipts of one), or when the object could not be told of a change.
alter table message_objects add column reads integer check(reads in(0,1));
alter table message_objects add column read_round integer not null default 0;
alter table message_objects add column read_hold integer not null default 0;
insert into message_object_state(k,v) values('read','off'),('read_round','1');
create trigger message_object_state_read after update of v on message_object_state when new.k='read' and new.v<>old.v begin update message_object_state set v=cast(v as integer)+1 where k='read_round'; end;
