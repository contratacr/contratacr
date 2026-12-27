-- The state of each quote and of each support case in an area of their own, that D1 may be the first to save (docs/infra/estados-primero-d1.md). Needs 0001, 0024, 0027 and 0051.
-- It only adds, AFTER 925 of Supabase and after the code that knows it: with this, the area `estados` begins to be copied. Never a name, a phone, an e-mail, an identity number, a link, a text or a file.
-- `quotes` and `cases`: 0, as always; compare, Supabase saves and D1 only counts what it would have said (`quotes_same`, `quotes_db_no`, `quotes_d1_no`; `cases_...`); 1, D1 first. Back to 0 at any time:
-- what waits is sent all the same. Undo: docs/infra/rollback/d1_0070_states_first.sql.
create table quote_states(_k text primary key,_h text not null,_at integer not null,_seen integer not null,
 id text not null,professional_id text not null,maker_id text,client_id text,project_id text,status text not null,valid_until text,accepted_at text,declined_at text,updated_at text,pro integer not null) without rowid;
create unique index quote_states_own on quote_states(id);
create table case_states(_k text primary key,_h text not null,_at integer not null,_seen integer not null,
 id text not null,user_id text not null,status text not null,user_confirmed integer not null,last_reply_at text,last_reply_role text) without rowid;
create unique index case_states_own on case_states(id);
insert into copy_state(area,k,v) select 'estados',s.key,s.value from json_each('{"schema":"1","complete":"0","fresh_at":"0","lease":"0","hold":"0","walk_on":"0","walk_run":"0","walk_done_at":"0","leads":"0","quotes":"0","cases":"0"}') s;
