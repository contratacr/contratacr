-- 829 (2026-12-25): the prices of a place and the national ones also reach the copy in Cloudflare D1 (docs/infra/precios-d1.md), with the queue of
-- price reports of the team. Three lists, only with what those screens show:
--  price_items: the products, without their history.
--  price_published: only the prices that are published. What waits, was rejected or was replaced is never in it.
--  price_report_queue: the reports of people that wait or are published, for the team. Not who reported: `reporter_mark` only tells two reports of
--  the same product and place apart. Never sent: who decided, notes, evidence and receipts.
-- No table changes. The same design as 814 and 816, whose function it uses. Needs 814. Service role only.
-- It waits here until it is applied; then it moves to supabase/migrations. Undo: docs/infra/rollback/829_price_copies.sql
begin;
set local lock_timeout='5s';

create view public.price_published as
 select o.id,o.item_id,o.place_id,o.price,o.currency,o.source_kind,o.source_id,case when o.source_kind like 'official%' then o.source_ref end source_ref,
  o.observed_at,o.valid_from,o.valid_to,o.stale_after,o.confidence,o.evidence_sha256 is not null has_evidence
 from public.price_observations o where o.moderation_status='published';
create view public.price_report_queue as
 select o.id,o.item_id,o.place_id,o.price,o.currency,o.observed_at,o.stale_after,o.moderation_status status,o.confidence,o.created_at,o.evidence_sha256 is not null has_evidence,
  md5(o.reporter_id::text||o.item_id::text||coalesce(o.place_id::text,'')) reporter_mark
 from public.price_observations o where o.source_kind='user_report' and o.moderation_status in('pending','published');

insert into public.area_sync_tables(tbl,area,keys,cols) values
 ('price_items','precios','{id}','{id,slug,kind,name,presentation,gtin,official_code,unit_base,unit_qty,rx_required,active}'),
 ('price_published','precios','{id}','{id,item_id,place_id,price,currency,source_kind,source_id,source_ref,observed_at,valid_from,valid_to,stale_after,confidence,has_evidence}'),
 ('price_report_queue','precios','{id}','{id,item_id,place_id,price,currency,observed_at,stale_after,status,confidence,created_at,has_evidence,reporter_mark}');
insert into public.area_sync_state(area) values('precios');

do $$ declare changed text;v text;begin
 select '('||string_agg(format('old.%I',c),',' order by n)||') is distinct from ('||string_agg(format('new.%I',c),',' order by n)||')' into changed
  from public.area_sync_tables t,unnest(t.cols) with ordinality x(c,n) where t.tbl='price_items';
 create trigger area_sync_note_insert after insert on public.price_items referencing new table as changed for each statement execute function public.area_sync_note('precios','id');
 execute format('create trigger area_sync_note_update after update on public.price_items for each row when (%s) execute function public.area_sync_note_row(''precios'',''id'')',changed);
 create trigger area_sync_note_delete after delete on public.price_items referencing old table as changed for each statement execute function public.area_sync_note('precios','id');
 -- Of an observation only its state and its confidence can change (price_observation_guard).
 foreach v in array array['price_published','price_report_queue'] loop
  execute format('create trigger area_sync_%1$s_insert after insert on public.price_observations referencing new table as changed for each statement execute function public.area_sync_note_view(%1$L,''id'')',v);
  execute format('create trigger area_sync_%1$s_update after update on public.price_observations for each row when((old.moderation_status,old.confidence) is distinct from (new.moderation_status,new.confidence)) execute function public.area_sync_note_view(%1$L,''id'')',v);
  execute format('create trigger area_sync_%1$s_delete after delete on public.price_observations referencing old table as changed for each statement execute function public.area_sync_note_view(%1$L,''id'')',v);
  execute format('revoke all on public.%I from public,anon,authenticated,service_role',v);execute format('grant select on public.%I to service_role',v);
 end loop;
end $$;
notify pgrst,'reload schema';
commit;
