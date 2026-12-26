-- D1 may be the first to save the notices of a person (docs/infra/avisos-primero-d1.md). PRIVATE. With 845 of Supabase, and after the code that knows them.
-- account_states: role and closed or not of each account. D1 is never first for an administrator or a closed account.
create table account_states(_k text primary key,_h text not null,_at integer not null,_seen integer not null,id text not null,role text,is_disabled integer) without rowid;
create unique index account_states_id on account_states(id);
-- `scope`: `off`, `chosen` (only those with first=1) or `all` (but those with first=0). Only a person changes it. Whoever still has something to
-- send stays with D1 until it is sent, whatever it says here. `leads`, of the area, is only changed by the cron (first.ts).
create table notice_people(user_id text primary key,first integer not null check(first in(0,1))) without rowid;
-- An account that is deleted is not remembered here either.
create trigger account_states_gone after delete on account_states begin delete from notice_people where user_id=old.id; end;
insert into copy_state(area,k,v) values('avisos','leads','0'),('avisos','scope','off');
-- The copy is complete again when it has the accounts too; until then the database answers.
update copy_state set v='0' where area='avisos' and k='complete';
