-- 919 (2026-12-27): one more area of the private copy, `comparador` (docs/infra/comparador-d1.md): what the price comparator reads besides the products and the
-- published prices of 829. Four lists, only with what /precios, the menu and the assistant show:
--  price_catalog: brand, category and search words of each product.   price_stores: name, section and state of each store.
--  price_offers_current: the price that each store publishes today.   price_replaced: prices of a place that another one replaced, for the lowest of each day.
-- Never sent: who reported or decided, notes, evidence, receipts, the files of the importers and the internal codes of a store.
-- No table and no rule changes, and nobody reads the view while COMPARE_D1_SYNC is off. Needs 276, 279, 761, 829 and 848. Service role only.
-- Undo: docs/infra/rollback/919_price_comparison_copies.sql.
begin;
set local lock_timeout='5s';
do $$ begin
 if not exists(select 1 from public.area_sync_tables where tbl='price_published') then raise exception 'Apply 829 first';end if;
 if (select prosrc from pg_proc where oid='public.area_sync_pending(text[])'::regprocedure) !~ '>60' then raise exception 'Apply 848 first';end if;
end $$;

create view public.price_replaced with(security_invoker=true) as
 select o.id,o.item_id,o.place_id,o.price,o.valid_from,o.valid_to,o.stale_after,s.valid_from replaced_at
 from public.price_observations o join public.price_observations s on s.id=o.superseded_by
 where o.moderation_status='superseded' and o.currency='CRC' and o.place_id is not null;
revoke all on public.price_replaced from public,anon,authenticated,service_role;
grant select on public.price_replaced to service_role;

insert into public.area_sync_tables(tbl,area,keys,cols) values
 ('price_catalog','comparador','{item_id}','{item_id,brand,category,search_norm}'),
 ('price_stores','comparador','{id}','{id,name,vertical_id,active}'),
 ('price_offers_current','comparador','{item_id,store_id,place_key}','{item_id,store_id,place_key,price,regular_price,source_url,observed_at,stale_after}'),
 ('price_replaced','comparador','{id}','{id,item_id,place_id,price,valid_from,valid_to,stale_after,replaced_at}');
insert into public.area_sync_state(area) values('comparador');

do $$ declare t record;args text;changed text;begin
 for t in select * from public.area_sync_tables where area='comparador' and tbl<>'price_replaced' loop
  select quote_literal(t.area)||string_agg(','||quote_literal(c),'' order by n) into args from unnest(t.keys) with ordinality x(c,n);
  select '('||string_agg(format('old.%I',c),',' order by n)||') is distinct from ('||string_agg(format('new.%I',c),',' order by n)||')' into changed from unnest(t.cols) with ordinality x(c,n);
  execute format('create trigger area_sync_note_insert after insert on public.%I referencing new table as changed for each statement execute function public.area_sync_note(%s)',t.tbl,args);
  execute format('create trigger area_sync_note_update after update on public.%I for each row when (%s) execute function public.area_sync_note_row(%s)',t.tbl,changed,args);
  execute format('create trigger area_sync_note_delete after delete on public.%I referencing old table as changed for each statement execute function public.area_sync_note(%s)',t.tbl,args);
 end loop;
end $$;
-- Of an observation only its state can change (price_observation_guard), and it is never born replaced nor deleted.
create trigger area_sync_price_replaced_update after update on public.price_observations for each row
 when((old.moderation_status='superseded') is distinct from (new.moderation_status='superseded')) execute function public.area_sync_note_view('price_replaced','id');
notify pgrst,'reload schema';
commit;
