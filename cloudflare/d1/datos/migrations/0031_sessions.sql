-- Whether a session is still open and its account active (docs/infra/sesion-en-d1.md): area `sesiones`, same rules as 0001. PRIVATE. With 846 of
-- Supabase. No e-mail, key, address or device: only numbers and yes or no.
create table session_accounts(_k text primary key,_h text not null,_at integer not null,_seen integer not null,
 id text not null,role text,is_disabled integer not null,blocked integer not null,enrolled integer not null,onboarded integer not null) without rowid;
create unique index session_accounts_id on session_accounts(id);
create table session_rows(_k text primary key,_h text not null,_at integer not null,_seen integer not null,id text not null,user_id text not null) without rowid;
create unique index session_rows_id on session_rows(id);
create index session_rows_user on session_rows(user_id);
-- Whom Supabase is asked about until `until` (milliseconds), whatever the copy says: written just before their account or sessions are closed.
create table session_stops(user_id text primary key,until integer not null) without rowid;
create trigger session_accounts_gone after delete on session_accounts begin delete from session_stops where user_id=old.id; end;
-- `scope`: `off` or `all`. Only a person changes it: `off` goes back to Supabase at once, without a deployment.
insert into copy_state(area,k,v) select 'sesiones',s.key,s.value from json_each('{"schema":"1","complete":"0","fresh_at":"0","lease":"0","hold":"0","walk_on":"0","walk_run":"0","walk_done_at":"0","scope":"off"}') s;
