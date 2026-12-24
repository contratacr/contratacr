-- The data of a business (docs/infra/negocio-d1.md): area `negocio`, same rules as 0001. PRIVATE: the e-mail of a place, places that are not
-- published, and who answered what about a place. The places are those of `resenas` (0002) and the photos those of `ficha` (0004).
alter table dir_verticals add column path_es text;
alter table dir_verticals add column path_en text;
alter table dir_place_managers add column role text;
alter table dir_place_media add column alt_es text;
alter table dir_place_media add column alt_en text;
-- One row per place, with the same `_k` as in dir_places: they are joined by it.
create table dir_place_details(_k text primary key,_h text not null,_at integer not null,_seen integer not null,
 id text not null,name_normalized text,country_code text,admin_area_3 text,address_line text,location_precision text,phone text,website text,email text,attributes text,revision integer,updated_at text,hours text,sources text) without rowid;
-- The search by name reads only this index.
create index dir_place_details_name on dir_place_details(name_normalized);
create table dir_place_attribute_answers(_k text primary key,_h text not null,_at integer not null,_seen integer not null,
 place_id text not null,key text not null,user_id text not null,answer text not null) without rowid;
create index dir_place_attribute_answers_place on dir_place_attribute_answers(place_id,key,user_id,answer);
create table dir_data_sources(_k text primary key,_h text not null,_at integer not null,_seen integer not null,
 id text not null,name text,kind text,license text,attribution text,url text,public_attribution integer) without rowid;
insert into copy_state(area,k,v) select 'negocio',s.key,s.value from json_each('{"schema":"1","complete":"0","fresh_at":"0","lease":"0","hold":"0","walk_on":"0","walk_run":"0","walk_done_at":"0"}') s;
