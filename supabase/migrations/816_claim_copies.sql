-- 816 (2026-12-24): one more area of the private copy, `reclamos` (docs/infra/reclamos-d1.md). Needs 814 (area_sync_note_view); independent of 815.
--  1. dir_claim_states: that a claim exists and when, for the counts. Which business, who and how, only while it waits: when it ends, the three
--     leave the view, and with that the copy.
--  2. dir_brand_claims_waiting: the claims of a brand that wait for the team: that they exist, nothing else.
--  3. dir_brand_managers, without who gave the permission nor the claim it came from. Those of the businesses are already in `resenas` (809).
--  4. dir_claimed_brands: the revision of a claimed brand, and its identifier in Wikidata, for whoever manages it. The rest of a brand is in `ficha` (812).
-- Never sent: documents, evidence, notes, the e-mail of a claim, codes and their fingerprints, attempts, who decided and why.
-- No table changes, and nothing changes for the current readers or for the areas already copied. Service role only.
-- Undo: docs/infra/rollback/816_claim_copies.sql (before that of 814).
begin;
set local lock_timeout='5s';

create view public.dir_claim_states with(security_invoker=true) as
 select c.id,c.created_at,case when w.waits then c.place_id end place_id,case when w.waits then c.claimant_id end claimant_id,case when w.waits then c.method end method,case when w.waits then c.status end status
 from public.dir_place_claims c cross join lateral(select c.status in('open','code_sent') waits) w;
create view public.dir_brand_claims_waiting with(security_invoker=true) as select id,created_at from public.dir_brand_claims where status='open';
create view public.dir_claimed_brands with(security_invoker=true) as select id,wikidata,revision from public.dir_brands where claim_status='claimed';

insert into public.area_sync_tables(tbl,area,keys,cols) values
 ('dir_claim_states','reclamos','{id}','{id,created_at,place_id,claimant_id,method,status}'),
 ('dir_brand_claims_waiting','reclamos','{id}','{id,created_at}'),
 ('dir_brand_managers','reclamos','{id}','{id,brand_id,user_id,status}'),
 ('dir_claimed_brands','reclamos','{id}','{id,wikidata,revision}');
insert into public.area_sync_state(area) values('reclamos');

do $$ declare t record;changed text;begin
 for t in select * from(values
   ('dir_place_claims','{place_id,claimant_id,method,status}'::text[],'dir_claim_states'),
   ('dir_brand_claims','{status}','dir_brand_claims_waiting'),
   ('dir_brand_managers','{brand_id,user_id,status}','dir_brand_managers'),
   ('dir_brands','{claim_status,wikidata,revision}','dir_claimed_brands')) x(src,watched,view) loop
  -- A wrong code only changes the attempts: it is not a change of the copy.
  select '('||string_agg(format('old.%I',c),',' order by n)||') is distinct from ('||string_agg(format('new.%I',c),',' order by n)||')' into changed from unnest(t.watched) with ordinality x(c,n);
  -- A new brand is never claimed yet. dir_brands already has the area_sync_queue_* of 814.
  if t.src<>'dir_brands' then execute format('create trigger area_sync_claim_insert after insert on public.%I referencing new table as changed for each statement execute function public.area_sync_note_view(%L,''id'')',t.src,t.view);end if;
  execute format('create trigger area_sync_claim_update after update on public.%I for each row when (%s) execute function public.area_sync_note_view(%L,''id'')',t.src,changed,t.view);
  execute format('create trigger area_sync_claim_delete after delete on public.%I referencing old table as changed for each statement execute function public.area_sync_note_view(%L,''id'')',t.src,t.view);
 end loop;
end $$;
revoke all on public.dir_claim_states,public.dir_brand_claims_waiting,public.dir_claimed_brands from public,anon,authenticated,service_role;
grant select on public.dir_claim_states,public.dir_brand_claims_waiting,public.dir_claimed_brands to service_role;
notify pgrst,'reload schema';
commit;
