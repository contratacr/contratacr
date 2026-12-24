-- The rest of the page of a place (docs/infra/ficha-d1.md): area `ficha`, same rules as 0001. PRIVATE: who uploaded each photo, photos under
-- review and drafts of dishes. The places are those of `resenas` (0002), here with what these reads need.
alter table dir_places add column admin_area_2 text;
alter table dir_places add column claim_status text;
alter table dir_places add column currency text;
alter table dir_places add column lat real;
alter table dir_places add column lng real;
create table dir_place_media(_k text primary key,_h text not null,_at integer not null,_seen integer not null,
 id text not null,place_id text not null,kind text not null,url text,origin text not null,uploader_id text,status text not null,category text,caption text,sort integer,photo_store text,path_1600 text,path_800 text,path_320 text,attribution text,created_at text) without rowid;
create table dir_brands(_k text primary key,_h text not null,_at integer not null,_seen integer not null,
 id text not null,slug text not null,name text,website text,description_es text,description_en text,status text not null,merged_into text,claim_status text) without rowid;
create table dir_place_brands(_k text primary key,_h text not null,_at integer not null,_seen integer not null,
 place_id text not null,brand_id text not null) without rowid;
create table dir_reservation_settings(_k text primary key,_h text not null,_at integer not null,_seen integer not null,
 place_id text not null,enabled integer,waitlist_enabled integer,party_max integer,horizon_days integer,min_notice_minutes integer,slots text) without rowid;
create table dir_events(_k text primary key,_h text not null,_at integer not null,_seen integer not null,
 id text not null,place_id text not null,title text,starts_at text not null,ends_at text,price_text text,description text,status text not null,moderation_status text) without rowid;
create table dir_place_offers(_k text primary key,_h text not null,_at integer not null,_seen integer not null,
 id text not null,place_id text not null,title text,terms text,starts_on text not null,ends_on text not null,on_checkin integer,status text not null,created_at text) without rowid;
create table dir_place_about(_k text primary key,_h text not null,_at integer not null,_seen integer not null,
 place_id text not null,about text) without rowid;
create table dir_place_order_links(_k text primary key,_h text not null,_at integer not null,_seen integer not null,
 place_id text not null,channel text,value text) without rowid;
create table pro_menu_settings(_k text primary key,_h text not null,_at integer not null,_seen integer not null,
 place_id text not null,prices_include_iva integer,prices_include_service integer,service_charge integer,iva_bps integer,service_bps integer,updated_at text) without rowid;
create table pro_menu_sections(_k text primary key,_h text not null,_at integer not null,_seen integer not null,
 id text not null,place_id text not null,name_es text,name_en text,description_es text,description_en text,sort integer,status text not null,created_at text) without rowid;
create table pro_menu_items(_k text primary key,_h text not null,_at integer not null,_seen integer not null,
 id text not null,section_id text not null,name_es text,name_en text,description_es text,description_en text,price_minor integer,dietary text,availability text,available_from text,available_until text,photo_url text,photo_alt_es text,photo_alt_en text,sort integer,status text not null,created_at text) without rowid;
create index dir_place_media_id on dir_place_media(id);
create index dir_place_media_place on dir_place_media(place_id,kind,status);
create index dir_place_media_uploader on dir_place_media(uploader_id,created_at desc) where uploader_id is not null;
create index dir_brands_id on dir_brands(id);
create index dir_brands_slug on dir_brands(slug);
create index dir_place_brands_place on dir_place_brands(place_id,brand_id);
create index dir_place_brands_brand on dir_place_brands(brand_id,place_id);
create index dir_reservation_settings_place on dir_reservation_settings(place_id);
create index dir_events_place on dir_events(place_id,starts_at);
create index dir_events_starts on dir_events(starts_at,id) where status='published' and moderation_status='published';
create index dir_place_offers_place on dir_place_offers(place_id,ends_on);
create index dir_place_about_place on dir_place_about(place_id);
create index dir_place_order_links_place on dir_place_order_links(place_id);
create index pro_menu_settings_place on pro_menu_settings(place_id);
create index pro_menu_sections_place on pro_menu_sections(place_id,sort);
create index pro_menu_items_section on pro_menu_items(section_id,sort);
insert into copy_state(area,k,v) select 'ficha',s.key,s.value from json_each('{"schema":"1","complete":"0","fresh_at":"0","lease":"0","hold":"0","walk_on":"0","walk_run":"0","walk_done_at":"0"}') s;
