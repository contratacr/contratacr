-- Whether the own account and professional rows changed since the browser read them (docs/infra/ficha-propia-d1.md): area `propia`, same rules as 0001.
-- PRIVATE, with 918 of Supabase. One mark per account; nothing of what the rows say. `scope`: `off`, `compare` or `all`; only a person changes it, and `off`
-- goes back to Supabase at once, without a deployment. own_row_checks: what comparing counted, without saying whose.
create table own_row_stamps(_k text primary key,_h text not null,_at integer not null,_seen integer not null,id text not null,rev text not null) without rowid;
create unique index own_row_stamps_id on own_row_stamps(id);
create table own_row_checks(day text not null,what text not null,n integer not null,primary key(day,what)) without rowid;
insert into copy_state(area,k,v) select 'propia',s.key,s.value from json_each('{"schema":"1","complete":"0","fresh_at":"0","lease":"0","hold":"0","walk_on":"0","walk_run":"0","walk_done_at":"0","scope":"off"}') s;
