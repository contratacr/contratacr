-- TEST ONLY (verticals plan: never to main/prod without Isaac's OK). Price feed round (2026-12-12): daily prices that
-- stores publish on their own websites (owner decision, lawyer-approved). Depends on 270_dir_core, 276_price_observations
-- and 279_price_compare. Closes the gaps the price pilot found:
-- * source kind 'store_web' (staleness rule: 3 days, so a store that stops publishing shows «último precio conocido»).
--   Scraped prices NEVER go to the append-only price_observations (it would grow every day forever): they live in
--   price_offers_current, ONE row per item × store (× branch), updated in place. The history goes to compressed daily
--   files outside the database (scripts/directory/prices/load-prices.mjs).
-- * price_stores: each store/chain that publishes prices, with its pricing scope: chain_online (one online price for the
--   whole chain, no place: Walmart, Más x Menos, MaxiPalí, PriceSmart, pharmacies) or branch (the site prices one branch:
--   Auto Mercado, Megasuper; the offer carries the dir_places id of that branch when it is known).
-- * price_offers_current: price, regular (non-sale) price, IVA flag, store SKU and the full source URL (≤1000 chars;
--   price_observations.source_ref stays ≤120).
-- * price_item_groups + price_items.group_id: groups equivalent items (same product in another size/brand) so the
--   comparator can show «equivalentes» by unit price; identical items share one price_item (GTIN).
-- * price_items.gtin refuses in-store weighed / variable-measure codes (GS1 prefix 2: 20–29, in Costa Rica mostly 26…).
-- * price item kind 'hardware' (ferretería; the directory vertical 'hardware' already exists).
-- * price_feed_load(input): batch upsert of catalogue items (no price_actions receipt: the feed is idempotent by GTIN/slug)
--   and of current offers; returns inserted/changed/unchanged counts. public_price_store_offers(item): current online
--   offers of one item (the comparator UI does not read it yet).
-- * ccr_db_size_mb(): database size in MB for the loader's size guard (SECURITY DEFINER, service_role only). CREATE OR
--   REPLACE on purpose: another change may add the same function.
-- Tables: RLS on, service_role only. Functions: pinned search_path, service_role only.
begin;

-- ---------------------------------------------------------------- widen checks (auto-named constraints)
do $$declare r record;begin
 for r in select c.conname,t.relname from pg_constraint c join pg_class t on t.oid=c.conrelid join pg_namespace n on n.oid=t.relnamespace
  where n.nspname='public' and c.contype='c' and (
   (t.relname='price_items' and pg_get_constraintdef(c.oid) like '%kind%''fuel''%''generic''%' and pg_get_constraintdef(c.oid) not like '%rx_required%')
   or (t.relname='price_staleness_rules' and (pg_get_constraintdef(c.oid) like '%source_kind%''user_report''%' or pg_get_constraintdef(c.oid) like '%item_kind%''generic''%'))
   or (t.relname='dir_data_sources' and pg_get_constraintdef(c.oid) like '%kind%''partner''%'))
 loop execute format('alter table public.%I drop constraint %I',r.relname,r.conname);end loop;
end $$;
alter table public.price_items add constraint price_items_kind_check check(kind in('fuel','lpg','medicine','grocery','generic','hardware'));
alter table public.price_staleness_rules add constraint price_staleness_rules_source_kind_check check(source_kind in('business','official_aresep','official_meic','user_report','store_web'));
alter table public.price_staleness_rules add constraint price_staleness_rules_item_kind_check check(item_kind in('*','fuel','lpg','medicine','grocery','generic','hardware'));
alter table public.dir_data_sources add constraint dir_data_sources_kind_check check(kind in('staff','owner','user','osm','official','partner','web'));
-- In-store weighed codes (GS1 prefix 2) are not product identifiers.
alter table public.price_items drop constraint if exists price_items_gtin_not_weighed;
alter table public.price_items add constraint price_items_gtin_not_weighed check(gtin is null or substr(lpad(gtin,14,'0'),2,1)<>'2');

insert into public.price_staleness_rules(source_kind,item_kind,mode,max_age,match_tolerance_pct,note) values
 ('store_web','*','least','3 days',null,'Precio publicado en el sitio web de la tienda: 3 días desde la última lectura diaria.')
on conflict do nothing;
insert into public.dir_data_sources(id,name,kind,license,attribution,url,allows_phone,share_alike,public_attribution) values
 ('store_web','Sitios web de las tiendas / store websites','web','Precio publicado por la tienda / price published by the store',
  'Precio publicado en el sitio web de la tienda / price published on the store website',null,false,false,true)
on conflict(id) do nothing;

-- ---------------------------------------------------------------- tables
create table if not exists public.price_item_groups(
 id uuid primary key default gen_random_uuid(),
 slug text not null unique check(slug~'^[a-z0-9](?:[a-z0-9-]{1,78}[a-z0-9])$'),
 name text not null check(length(btrim(name)) between 2 and 160),
 category text check(category~'^[a-z][a-z0-9_]{1,39}$'),
 unit_base text not null check(unit_base in('l','kg','unit','dose')),
 created_at timestamptz not null default clock_timestamp()
);
alter table public.price_items add column if not exists group_id uuid references public.price_item_groups(id);
create index if not exists price_items_group on public.price_items(group_id) where group_id is not null;

create table if not exists public.price_stores(
 id text primary key check(id~'^[a-z][a-z0-9_]{1,30}$'),
 name text not null check(length(btrim(name)) between 2 and 80),
 vertical_id text not null references public.dir_verticals(id),
 website text not null check(website~'^https://[^\s"<>]{3,}$' and length(website)<=200),
 pricing_scope text not null check(pricing_scope in('chain_online','branch')),
 default_place_id uuid references public.dir_places(id),
 iva_included boolean,
 note text check(length(note)<=300),
 active boolean not null default true,
 created_at timestamptz not null default clock_timestamp()
);
insert into public.price_stores(id,name,vertical_id,website,pricing_scope,iva_included,note) values
 ('walmart','Walmart','grocery','https://www.walmart.co.cr','chain_online',true,null),
 ('masxmenos','Más x Menos','grocery','https://www.masxmenos.cr','chain_online',true,null),
 ('maxipali','MaxiPalí','grocery','https://www.maxipali.co.cr','chain_online',true,null),
 ('megasuper','Megasuper','grocery','https://www.megasuper.com','branch',true,'El sitio muestra los precios de su sucursal predeterminada.'),
 ('automercado','Auto Mercado','grocery','https://automercado.cr','branch',true,'El sitio muestra los precios de la sucursal elegida (AM Moravia por defecto).'),
 ('pricesmart','PriceSmart','grocery','https://www.pricesmart.com/es-cr','chain_online',true,'Club de precios: presentaciones de volumen; requiere membresía para comprar.'),
 ('sucre','Farmacia Sucre','pharmacy','https://sucreenlinea.com','chain_online',true,null),
 ('fischel','Farmacia Fischel','pharmacy','https://fischelenlinea.com','chain_online',true,null),
 ('labomba','Farmacia La Bomba','pharmacy','https://www.farmacialabomba.com','chain_online',true,null)
on conflict(id) do nothing;

create table if not exists public.price_offers_current(
 item_id uuid not null references public.price_items(id),
 store_id text not null references public.price_stores(id),
 place_id uuid references public.dir_places(id),
 place_key uuid generated always as (coalesce(place_id,'00000000-0000-0000-0000-000000000000'::uuid)) stored,
 currency text not null default 'CRC' check(currency~'^[A-Z]{3}$'),
 price numeric(14,2) not null check(price>0 and price<100000000),
 regular_price numeric(14,2) check(regular_price is null or (regular_price>price and regular_price<100000000)),
 iva_included boolean,
 store_sku text check(length(store_sku) between 1 and 80),
 source_url text not null check(source_url~'^https://[^\s"<>]{8,}$' and length(source_url)<=1000),
 source_kind text not null default 'store_web' check(source_kind='store_web'),
 observed_at timestamptz not null,
 price_since timestamptz not null,
 stale_after timestamptz not null,
 updated_at timestamptz not null default clock_timestamp(),
 primary key(item_id,store_id,place_key),
 check(price_since<=observed_at)
);
create index if not exists price_offers_current_store on public.price_offers_current(store_id,observed_at);

-- ---------------------------------------------------------------- guards
create or replace function public.price_offer_guard() returns trigger
language plpgsql security invoker set search_path=public,pg_temp as $$
declare i public.price_items;
begin
 select * into i from public.price_items where id=new.item_id;
 if i.rx_required then raise exception 'Prescription medicine prices are never public' using errcode='23514',hint='price_rx_not_public';end if;
 if i.kind in('fuel','lpg') then raise exception 'Fuel prices are national (ARESEP)' using errcode='23514',hint='price_fuel_national';end if;
 new.stale_after:=public.price_stale_after('store_web',i.kind,new.observed_at,null);
 new.updated_at:=clock_timestamp();
 return new;
end $$;
drop trigger if exists price_offers_current_guard on public.price_offers_current;
create trigger price_offers_current_guard before insert or update on public.price_offers_current for each row execute function public.price_offer_guard();

-- ---------------------------------------------------------------- batch load (feed)
-- Input: {storeId, observedAt, withCatalog?:boolean (default false), items:[{slug, kind:'grocery'|'medicine'|'generic'|'hardware', name, gtin?, brand?, category,
--   presentation?, unitBase, unitQty, groupSlug?}], offers:[{itemSlug, gtin?, placeId?, price, regularPrice?, ivaIncluded?,
--   storeSku?, sourceUrl}]} (≤2000 items, ≤2000 offers). Items: matched by GTIN, else slug; a new item is created with its
--   catalogue row only with withCatalog; an existing one keeps its data (the catalogue is curated). Medicine enters only as over-the-counter
--   and only with "otc":true (the feed carries a curated over-the-counter list; anything else is skipped, never stored). Offers: upserted in place; price_since only moves when the price changes.
create or replace function public.price_feed_load(p_input jsonb) returns jsonb
language plpgsql security invoker set search_path=public,pg_temp as $$
declare st public.price_stores;obs timestamptz;x jsonb;iid uuid;gid uuid;n_new_items integer:=0;n_ins integer:=0;n_chg integer:=0;n_same integer:=0;n_skip integer:=0;
 prev public.price_offers_current;pr numeric;rp numeric;pid uuid;g text;
begin
 if jsonb_typeof(p_input)<>'object' or jsonb_typeof(coalesce(p_input->'items','[]'))<>'array' or jsonb_typeof(coalesce(p_input->'offers','[]'))<>'array'
  or jsonb_array_length(coalesce(p_input->'items','[]'))>2000 or jsonb_array_length(coalesce(p_input->'offers','[]'))>2000 then
  raise exception 'Invalid feed' using errcode='22023';end if;
 select * into st from public.price_stores where id=p_input->>'storeId' and active;
 if not found then raise exception 'Unknown store' using errcode='P0002';end if;
 begin obs:=(p_input->>'observedAt')::timestamptz;exception when others then raise exception 'Invalid feed' using errcode='22023';end;
 if obs is null or obs>clock_timestamp()+interval '5 minutes' or obs<clock_timestamp()-interval '3 days' then raise exception 'Invalid feed date' using errcode='22023';end if;
 for x in select * from jsonb_array_elements(coalesce(p_input->'items','[]')) loop
  g:=nullif(x->>'gtin','');
  select id into iid from public.price_items where (g is not null and gtin=g) or slug=x->>'slug' order by (gtin is not distinct from g) desc limit 1;
  if iid is null then
   if coalesce(x->>'kind','') not in('grocery','medicine','generic','hardware') or (x->>'kind'='medicine' and coalesce(x->>'otc','')<>'true') then
    n_skip:=n_skip+1;continue;end if;
   gid:=null;
   if nullif(x->>'groupSlug','') is not null then
    insert into public.price_item_groups(slug,name,category,unit_base)
    values(x->>'groupSlug',coalesce(nullif(x->>'groupName',''),x->>'name'),x->>'category',public.price_norm_unit(x->>'unitBase'))
    on conflict(slug) do update set slug=excluded.slug returning id into gid;
   end if;
   begin
    insert into public.price_items(id,slug,kind,gtin,name,presentation,unit_base,unit_qty,rx_required,group_id)
    values(gen_random_uuid(),x->>'slug',x->>'kind',g,btrim(x->>'name'),nullif(btrim(coalesce(x->>'presentation','')),''),x->>'unitBase',(x->>'unitQty')::numeric,false,gid)
    returning id into iid;
    -- The catalogue row makes the item visible in /precios search and category lists (public_price_search/overview),
    -- which still read price_observations only: added only with withCatalog=true, once the comparator reads offers.
    if coalesce((p_input->>'withCatalog')::boolean,false) then
     insert into public.price_catalog(item_id,brand,category,aliases,search_norm,source_id)
     values(iid,nullif(btrim(coalesce(x->>'brand','')),''),x->>'category','{}',
      left(public.dir_normalize(concat_ws(' ',x->>'name',x->>'presentation',x->>'brand')),2000),'store_web');
    end if;
    n_new_items:=n_new_items+1;
   exception when check_violation or unique_violation or invalid_text_representation or not_null_violation then n_skip:=n_skip+1;
   end;
  end if;
  iid:=null;
 end loop;
 for x in select * from jsonb_array_elements(coalesce(p_input->'offers','[]')) loop
  -- By slug, else by GTIN (an item created earlier under another slug keeps its id).
  select id into iid from public.price_items where (slug=x->>'itemSlug' or (nullif(x->>'gtin','') is not null and gtin=x->>'gtin')) and active and not rx_required
   order by (slug=x->>'itemSlug') desc limit 1;
  if iid is null or jsonb_typeof(x->'price')<>'number' then n_skip:=n_skip+1;continue;end if;
  pr:=round((x->>'price')::numeric,2);rp:=case when jsonb_typeof(x->'regularPrice')='number' then round((x->>'regularPrice')::numeric,2) end;
  if rp is not null and rp<=pr then rp:=null;end if;
  pid:=coalesce(case when st.pricing_scope='branch' then nullif(x->>'placeId','')::uuid end,case when st.pricing_scope='branch' then st.default_place_id end);
  select * into prev from public.price_offers_current where item_id=iid and store_id=st.id and place_key=coalesce(pid,'00000000-0000-0000-0000-000000000000'::uuid) for update;
  begin
   if prev.item_id is null then
    insert into public.price_offers_current(item_id,store_id,place_id,price,regular_price,iva_included,store_sku,source_url,observed_at,price_since,stale_after)
    values(iid,st.id,pid,pr,rp,coalesce((x->>'ivaIncluded')::boolean,st.iva_included),nullif(x->>'storeSku',''),x->>'sourceUrl',obs,obs,'infinity');
    n_ins:=n_ins+1;
   elsif prev.observed_at<obs then
    update public.price_offers_current set price=pr,regular_price=rp,iva_included=coalesce((x->>'ivaIncluded')::boolean,st.iva_included),
     store_sku=nullif(x->>'storeSku',''),source_url=x->>'sourceUrl',observed_at=obs,
     price_since=case when prev.price=pr then prev.price_since else obs end
    where item_id=iid and store_id=st.id and place_key=prev.place_key;
    if prev.price=pr and prev.regular_price is not distinct from rp then n_same:=n_same+1;else n_chg:=n_chg+1;end if;
   else n_same:=n_same+1;
   end if;
  exception when check_violation or invalid_text_representation then n_skip:=n_skip+1;
  end;
  prev:=null;iid:=null;
 end loop;
 return jsonb_build_object('storeId',st.id,'newItems',n_new_items,'inserted',n_ins,'changed',n_chg,'unchanged',n_same,'skipped',n_skip);
end $$;

-- ---------------------------------------------------------------- reader
-- Current (and stale, flagged) online offers of one item, cheapest first. Never prescription items, never fuel.
create or replace function public.public_price_store_offers(p_item_slug text) returns jsonb
language sql stable security invoker set search_path=public,pg_temp as $$
 select case when p_item_slug ~ '^[a-z0-9](?:[a-z0-9-]{1,78}[a-z0-9])$' then (
  select jsonb_build_object('itemSlug',i.slug,'name',i.name,'presentation',i.presentation,'unitBase',public.price_norm_unit(i.unit_base),
   'offers',coalesce((select jsonb_agg(jsonb_build_object('store',s.name,'storeId',s.id,'scope',s.pricing_scope,
     'placeSlug',(select p.slug from public.dir_places p where p.id=o.place_id and public.price_place_visible(p.id)),
     'price',o.price,'regularPrice',o.regular_price,'onSale',o.regular_price is not null,'ivaIncluded',o.iva_included,
     'unitPrice',round(o.price/public.price_norm_qty(i.unit_base,i.unit_qty),2),'sourceUrl',o.source_url,
     'observedAt',o.observed_at,'priceSince',o.price_since,'stale',o.stale_after<=clock_timestamp())
     order by o.stale_after<=clock_timestamp(),o.price,s.name)
    from public.price_offers_current o join public.price_stores s on s.id=o.store_id and s.active where o.item_id=i.id),'[]'))
  from public.price_items i where i.slug=p_item_slug and i.active and not i.rx_required and i.kind not in('fuel','lpg')) end $$;

-- ---------------------------------------------------------------- database size (size guard)
create or replace function public.ccr_db_size_mb() returns numeric
language sql stable security definer set search_path=pg_catalog,pg_temp as $$
 select round(pg_database_size(current_database())/1048576.0,1) $$;
revoke all on function public.ccr_db_size_mb() from public,anon,authenticated;
grant execute on function public.ccr_db_size_mb() to service_role;

-- ---------------------------------------------------------------- privileges
do $$declare n text;begin foreach n in array array['price_item_groups','price_stores','price_offers_current'] loop
 execute format('alter table public.%I enable row level security',n);
 execute format('revoke all on public.%I from public,anon,authenticated,service_role',n);
 if n='price_offers_current' then execute format('grant select,insert,update,delete on public.%I to service_role',n);
 else execute format('grant select,insert,update on public.%I to service_role',n);end if;
end loop;end $$;
do $$declare f text;begin
 foreach f in array array['public.price_offer_guard()','public.price_feed_load(jsonb)','public.public_price_store_offers(text)'] loop
  execute format('revoke all on function %s from public,anon,authenticated',f);
  if f<>'public.price_offer_guard()' then execute format('grant execute on function %s to service_role',f);end if;
 end loop;end $$;
notify pgrst,'reload schema';
commit;
