-- Saved lists and saved listings (docs/infra/guardados-d1.md): area `guardados`, same rules as 0001. PRIVATE: who saved what, and the
-- key of each shared link. The places are those of `resenas` (0002), here with the zone and the names of their section.
alter table dir_places add column locality text;
alter table dir_places add column admin_area_1 text;
alter table dir_verticals add column name_es text;
alter table dir_verticals add column name_en text;
create table dir_saved_lists(_k text primary key,_h text not null,_at integer not null,_seen integer not null,
 id text not null,owner_id text not null,name text,status text not null,share_token text,revision integer,created_at text) without rowid;
create index dir_saved_lists_owner on dir_saved_lists(owner_id,status,created_at);
create index dir_saved_lists_token on dir_saved_lists(share_token) where share_token is not null;
create table dir_saved_list_items(_k text primary key,_h text not null,_at integer not null,_seen integer not null,
 list_id text not null,place_id text not null,added_at text,removed_at text) without rowid;
create index dir_saved_list_items_list on dir_saved_list_items(list_id,added_at desc);
create table dir_listing_saves(_k text primary key,_h text not null,_at integer not null,_seen integer not null,
 listing_id text not null,profile_id text not null,created_at text) without rowid;
create index dir_listing_saves_profile on dir_listing_saves(profile_id,created_at desc);
create table dir_listings(_k text primary key,_h text not null,_at integer not null,_seen integer not null,
 id text not null,public_code text not null,vertical text,status text,moderation_status text,title text,price_minor integer,currency text,expires_at text) without rowid;
create index dir_listings_id on dir_listings(id);
create index dir_listings_code on dir_listings(public_code);
insert into copy_state(area,k,v) select 'guardados',s.key,s.value from json_each('{"schema":"1","complete":"0","fresh_at":"0","lease":"0","hold":"0","walk_on":"0","walk_run":"0","walk_done_at":"0"}') s;
