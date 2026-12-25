-- The prices of a place, the national ones and the queue of price reports (docs/infra/precios-d1.md): area `precios`, same rules as 0001. PRIVATE.
-- Same columns as src/lib/data-d1/tables.ts. `price_published` only holds what is published; the public readers use no other list of prices.
-- `price_report_queue` is only for the team. Who reported, who decided, notes and evidence stay in the source.
create table price_items(_k text primary key,_h text not null,_at integer not null,_seen integer not null,
 id text not null,slug text not null,kind text not null,name text not null,presentation text,gtin text,official_code text,unit_base text not null,unit_qty real not null,rx_required integer not null,active integer not null) without rowid;
create index price_items_id on price_items(id);
create index price_items_kind on price_items(kind,active,rx_required);
create table price_published(_k text primary key,_h text not null,_at integer not null,_seen integer not null,
 id text not null,item_id text not null,place_id text,price real not null,currency text not null,source_kind text not null,source_id text not null,source_ref text,observed_at text not null,valid_from text not null,valid_to text,stale_after text not null,confidence text not null,has_evidence integer not null) without rowid;
create index price_published_place on price_published(place_id,item_id);
create table price_report_queue(_k text primary key,_h text not null,_at integer not null,_seen integer not null,
 id text not null,item_id text not null,place_id text,price real not null,currency text not null,observed_at text not null,stale_after text not null,status text not null,confidence text not null,created_at text not null,has_evidence integer not null,reporter_mark text not null) without rowid;
create index price_report_queue_status on price_report_queue(status,created_at);
create index price_report_queue_item on price_report_queue(item_id,place_id);
insert into copy_state(area,k,v) select 'precios',s.key,s.value
 from json_each('{"schema":"1","complete":"0","fresh_at":"0","lease":"0","hold":"0","walk_on":"0","walk_run":"0","walk_done_at":"0"}') s;
