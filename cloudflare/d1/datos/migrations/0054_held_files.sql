-- Which files the team holds back now (docs/infra/archivos-retenidos-d1.md): area `retenidos`, same rules as 0001. PRIVATE, and only the SHA-256 of each one. With 915 of Supabase.
create table held_files(_k text primary key,_h text not null,_at integer not null,_seen integer not null,id text not null) without rowid;
create unique index held_files_id on held_files(id);
-- The files that Supabase decides about until `until` (milliseconds), whatever the copy says: written just before one is held back or given back.
create table held_file_stops(id text primary key,until integer not null) without rowid;
-- `scope`: `off` or `all`. Only a person changes it: `off` goes back to Supabase at once, without a deployment.
insert into copy_state(area,k,v) select 'retenidos',s.key,s.value from json_each('{"schema":"1","complete":"0","fresh_at":"0","lease":"0","hold":"0","walk_on":"0","walk_run":"0","walk_done_at":"0","scope":"off"}') s;
