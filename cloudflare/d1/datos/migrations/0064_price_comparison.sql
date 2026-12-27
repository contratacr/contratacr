-- The price comparator (docs/infra/comparador-d1.md): area `comparador`, same rules as 0001. PRIVATE. With 919 of Supabase. Needs 0018 (the products and the published prices) and 0029 (the counts).
-- Same columns as src/lib/data-d1/tables.ts. Only what /precios, the menu and the assistant show: no person, no note, no internal code of a store.
create table price_catalog(_k text primary key,_h text not null,_at integer not null,_seen integer not null,
 item_id text not null,brand text,category text not null,search_norm text not null) without rowid;
create unique index price_catalog_item on price_catalog(item_id);
create table price_stores(_k text primary key,_h text not null,_at integer not null,_seen integer not null,
 id text not null,name text not null,vertical_id text not null,active integer not null) without rowid;
create unique index price_stores_id on price_stores(id);
-- What each store publishes today on its own website: one row for each product and store.
create table price_offers_current(_k text primary key,_h text not null,_at integer not null,_seen integer not null,
 item_id text not null,store_id text not null,place_key text not null,price real not null,regular_price real,source_url text not null,observed_at text not null,stale_after text not null) without rowid;
create index price_offers_current_item on price_offers_current(item_id,store_id);
create index price_offers_current_fresh on price_offers_current(stale_after);
-- Prices that another one replaced, only for the lowest price of each day. The current prices are never read from here.
create table price_replaced(_k text primary key,_h text not null,_at integer not null,_seen integer not null,
 id text not null,item_id text not null,place_id text not null,price real not null,valid_from text not null,valid_to text,stale_after text not null,replaced_at text not null) without rowid;
create index price_replaced_item on price_replaced(item_id,stale_after);
-- The comparator asks by product; the page of a place, by place (0018).
create index price_published_item on price_published(item_id,place_id);
create index price_items_slug on price_items(slug);
-- `scope`: `off`, `compare` (Supabase answers and it is counted whether D1 said the same) or `all`. Only a person changes it: `off` goes back at once, without a deployment.
insert into copy_state(area,k,v) select 'comparador',s.key,s.value from json_each('{"schema":"1","complete":"0","fresh_at":"0","lease":"0","hold":"0","walk_on":"0","walk_run":"0","walk_done_at":"0","scope":"off"}') s;
