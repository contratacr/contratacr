-- The addresses of the professionals and the profiles that are now a business (docs/infra/enlaces-d1.md): area `enlaces`, same rules as 0001.
create table profile_address_rows(_k text primary key,_h text not null,_at integer not null,_seen integer not null,
 slug text not null,professional_id text not null,address text not null,tail text not null) without rowid;
create index profile_address_rows_slug on profile_address_rows(slug);
create index profile_address_rows_address on profile_address_rows(address);
create index profile_address_rows_tail on profile_address_rows(tail);
create table moved_profile_rows(_k text primary key,_h text not null,_at integer not null,_seen integer not null,
 professional_id text not null,place_id text not null,legacy_slug text not null) without rowid;
create index moved_profile_rows_professional on moved_profile_rows(professional_id);
create index moved_profile_rows_slug on moved_profile_rows(legacy_slug);
insert into copy_state(area,k,v) select 'enlaces',s.key,s.value from json_each('{"schema":"1","complete":"0","fresh_at":"0","lease":"0","hold":"0","walk_on":"0","walk_run":"0","walk_done_at":"0"}') s;
