-- How each listing of a seller is, in an area of its own, so that it may be judged before Supabase answers (docs/infra/anuncios-primero-d1.md). Needs 0001.
-- It only adds, AFTER 985 of Supabase and after the code that knows it: with this, the area `inventario` begins to be copied. Never a title, a description, a price, the exact place, a plate, a VIN, a plan, a folio or a contact.
-- Undo: docs/infra/rollback/d1_0076_listing_states.sql.
create table listing_states(_k text primary key,_h text not null,_at integer not null,_seen integer not null,
 id text not null,code text not null,seller_id text not null,vertical text not null,seller_kind text not null,place_id text,status text not null,moderation_status text not null,currency text not null,operation text,
 revision integer not null,published_at text,expires_at text,complete integer not null) without rowid;
create unique index listing_states_own on listing_states(id);
create index listing_states_seller on listing_states(seller_id,vertical,status);
create index listing_states_code on listing_states(code);
create table listing_photo_states(_k text primary key,_h text not null,_at integer not null,_seen integer not null,
 id text not null,listing_id text not null,sha256 text not null,sort integer not null) without rowid;
create index listing_photo_states_of on listing_photo_states(listing_id);
create table listing_sellers(_k text primary key,_h text not null,_at integer not null,_seen integer not null,
 id text not null,verified integer not null,autos integer not null,homes integer not null,private_max integer not null,business_max integer not null,photos_min integer not null) without rowid;
create unique index listing_sellers_own on listing_sellers(id);
create table listing_models(_k text primary key,_h text not null,_at integer not null,_seen integer not null,
 id integer not null,make_id integer not null) without rowid;
create unique index listing_models_own on listing_models(id);
insert into copy_state(area,k,v) select 'inventario',s.key,s.value from json_each('{"schema":"1","complete":"0","fresh_at":"0","lease":"0","hold":"0","walk_on":"0","walk_run":"0","walk_done_at":"0"}') s;
