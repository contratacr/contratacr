-- The hours and the services of each claimed business in an area of their own, that D1 may be the first to save (docs/infra/lo-del-dueno-primero-d1.md, section 8). Needs 0005, 0024, 0027 and 0051.
-- It only adds, AFTER 914 of Supabase and after the code that knows it: with this, the area `horarios` begins to be copied. Off until `hours` and `attributes` are 1, each on its own. Back to 0 at
-- any time: what waits is sent all the same. Never a phone or an e-mail: the contact of a business is still written only in Supabase.
create table dir_place_facts(_k text primary key,_h text not null,_at integer not null,_seen integer not null,
 place_id text not null,revision integer not null,updated_at text,hours text not null,attributes text not null) without rowid;
create unique index dir_place_facts_own on dir_place_facts(place_id);
insert into copy_state(area,k,v) select 'horarios',s.key,s.value from json_each('{"schema":"1","complete":"0","fresh_at":"0","lease":"0","hold":"0","walk_on":"0","walk_run":"0","walk_done_at":"0","leads":"0","hours":"0","attributes":"0"}') s;
