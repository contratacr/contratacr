-- Vehicles and properties for sale or rent (docs/infra/anuncios-d1.md): area `anuncios`, same rules as 0001. Only what anyone sees of a listing that is
-- public now. Who sells, the exact place, plate, VIN, plan and folio numbers, and the requests of buyers stay in the source.
create table dir_listing_pages(_k text primary key,_h text not null,_at integer not null,_seen integer not null,
 id text not null,code text not null,vertical text not null,place_slug text,make_slug text,make_name text,published_at text,expires_at text,financing_until text,page text) without rowid;
create index dir_listing_pages_code on dir_listing_pages(code);
create index dir_listing_pages_place on dir_listing_pages(place_slug,vertical,published_at) where place_slug is not null;
create index dir_listing_pages_id on dir_listing_pages(id,expires_at);
create index dir_listing_pages_make on dir_listing_pages(vertical,make_slug,make_name,expires_at) where make_slug is not null;
create table dir_listing_photo_files(_k text primary key,_h text not null,_at integer not null,_seen integer not null,
 id text not null,listing_id text not null,path_1600 text not null,path_800 text not null,path_320 text not null) without rowid;
create index dir_listing_photo_files_id on dir_listing_photo_files(id);
insert into copy_state(area,k,v) select 'anuncios',s.key,s.value from json_each('{"schema":"1","complete":"0","fresh_at":"0","lease":"0","hold":"0","walk_on":"0","walk_run":"0","walk_done_at":"0"}') s;
