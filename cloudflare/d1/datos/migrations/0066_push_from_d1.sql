-- The push of a notice that D1 saves first goes to the object of that person without going through the queue of the database (docs/infra/push-directo.md). PRIVATE. With 923 of Supabase. Needs
-- 0014 and 0030. Before or after the code that knows it: everything starts off.
-- app_phone_accounts: area `aparatos`, same rules as 0001: which accounts have the app with its notices on. Never a token, a device or an hour.
create table app_phone_accounts(_k text primary key,_h text not null,_at integer not null,_seen integer not null,id text not null) without rowid;
create unique index app_phone_accounts_id on app_phone_accounts(id);
insert into copy_state(area,k,v) select 'aparatos',s.key,s.value from json_each('{"schema":"1","complete":"0","fresh_at":"0","lease":"0","hold":"0","walk_on":"0","walk_run":"0","walk_done_at":"0"}') s;
-- push_dues: written in the same transaction as its notice, and it stays until the object has it. Identifiers and hours, never a text. `k`: the note of the notice in pending_writes, that
-- goes first. `mode`: `go`, or `compare`: nothing is sent, it is only counted. `offered`: an object may already have it.
create table push_dues(envio text primary key,aviso text not null,persona text not null,nacio integer not null,k text not null,mode text not null check(mode in('go','compare')),phone integer not null,next_at integer not null,offered integer not null default 0) without rowid;
create index push_dues_next on push_dues(next_at);
create index push_dues_notice on push_dues(aviso);
-- A notice that is deleted, by its person or with its account, takes its push with it.
create trigger push_dues_gone after delete on notifications begin delete from push_dues where aviso=old.id; end;
-- `push`: 0, as always; compare, the queue of the database sends and D1 only counts what it would have done (`push_same`, `push_only_d1`, `push_only_db`, `push_other`, `push_gone`); 1, D1 first.
-- Only a person changes it. Back to 0 at any time: what was already given to an object is finished by it.
insert into copy_state(area,k,v) values('avisos','push','0');
