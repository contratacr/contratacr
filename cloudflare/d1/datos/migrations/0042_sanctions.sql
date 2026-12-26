-- Who and what is under a sanction now (docs/infra/sanciones-d1.md): area `sanciones`, same rules as 0001. PRIVATE, without any reason. With 856 of Supabase.
create table sanctioned_accounts(_k text primary key,_h text not null,_at integer not null,_seen integer not null,id text not null,until text,banned integer not null) without rowid;
create unique index sanctioned_accounts_id on sanctioned_accounts(id);
create table held_content(_k text primary key,_h text not null,_at integer not null,_seen integer not null,kind text not null,id text not null) without rowid;
create unique index held_content_id on held_content(kind,id);
-- The people and the content that Supabase decides about until `until` (milliseconds), whatever the copy says: written just before a sanction changes.
create table sanction_stops(id text primary key,until integer not null) without rowid;
-- `scope`: `off` or `all`. Only a person changes it: `off` goes back to Supabase at once, without a deployment.
insert into copy_state(area,k,v) select 'sanciones',s.key,s.value from json_each('{"schema":"1","complete":"0","fresh_at":"0","lease":"0","hold":"0","walk_on":"0","walk_run":"0","walk_done_at":"0","scope":"off"}') s;
