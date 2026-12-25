-- 833 (2026-12-25): one more area of the private copy, `votos` (docs/infra/votos-d1.md). Needs 809 and 814; independent of 815 to 832.
--  pro_review_states: each review of a professional: who wrote it, whose profile it is on and whether it is shown. Never its text or stars.
--  pro_review_votes:  who finds a review useful now. A vote that was taken back is not sent.
-- The reactions («Gracias», «Me encanta», «Uy») are already in the area `resenas`. Voting and reacting are still decided in this database.
-- No table changes, and nothing changes for the current readers or for the areas already copied. Service role only.
-- It waits here until it is applied; then it moves to supabase/migrations. Undo: docs/infra/rollback/833_professional_review_vote_copies.sql (before that of 814).
begin;
set local lock_timeout='5s';

create view public.pro_review_states with(security_invoker=true) as
 select r.id,r.professional_id,r.client_id,p.profile_id owner_id,coalesce(r.moderation_status='published',false) published,
  exists(select 1 from public.moderation_holds h where h.target_type='review' and h.target_id=r.id and h.active) held
 from public.reviews r join public.professionals p on p.id=r.professional_id;
create view public.pro_review_votes with(security_invoker=true) as select v.review_id,v.voter_id from public.review_helpful_votes v where v.active;
revoke all on public.pro_review_states,public.pro_review_votes from public,anon,authenticated,service_role;
grant select on public.pro_review_states,public.pro_review_votes to service_role;

insert into public.area_sync_tables(tbl,area,keys) values('pro_review_states','votos','{id}'),('pro_review_votes','votos','{review_id,voter_id}');
insert into public.area_sync_state(area) values('votos');

create trigger area_sync_review_state_insert after insert on public.reviews referencing new table as changed for each statement execute function public.area_sync_note_view('pro_review_states','id');
create trigger area_sync_review_state_update after update on public.reviews for each row when(
 (old.professional_id,old.client_id,old.moderation_status) is distinct from (new.professional_id,new.client_id,new.moderation_status))
 execute function public.area_sync_note_view('pro_review_states','id');
create trigger area_sync_review_state_delete after delete on public.reviews referencing old table as changed for each statement execute function public.area_sync_note_view('pro_review_states','id');
create trigger area_sync_review_vote_insert after insert on public.review_helpful_votes referencing new table as changed for each statement execute function public.area_sync_note_view('pro_review_votes','review_id','voter_id');
create trigger area_sync_review_vote_update after update on public.review_helpful_votes for each row when(old.active is distinct from new.active)
 execute function public.area_sync_note_view('pro_review_votes','review_id','voter_id');
create trigger area_sync_review_vote_delete after delete on public.review_helpful_votes referencing old table as changed for each statement execute function public.area_sync_note_view('pro_review_votes','review_id','voter_id');

-- A decision of the team touches the review it is about; a profile that changes hands, the reviews on it.
create function public.area_sync_note_review_state() returns trigger language plpgsql security definer set search_path=public,pg_temp as $$
begin
 if not public.area_sync_active('votos') then return null;end if;
 if tg_table_name='moderation_holds' then
  insert into public.area_sync_log(area,tbl,k) select distinct 'votos','pro_review_states',jsonb_build_array(v.j->'target_id')::text
   from(values(case when tg_op<>'INSERT' then to_jsonb(old) end),(case when tg_op<>'DELETE' then to_jsonb(new) end)) v(j) where v.j->>'target_type'='review';
 else
  insert into public.area_sync_log(area,tbl,k) select 'votos','pro_review_states',jsonb_build_array(r.id)::text from public.reviews r where r.professional_id=(to_jsonb(new)->>'id')::uuid;
 end if;
 return null;
end $$;
revoke all on function public.area_sync_note_review_state() from public,anon,authenticated;
create trigger area_sync_review_state after insert or update or delete on public.moderation_holds for each row execute function public.area_sync_note_review_state();
create trigger area_sync_review_state after update of profile_id on public.professionals for each row when(old.profile_id is distinct from new.profile_id) execute function public.area_sync_note_review_state();
notify pgrst,'reload schema';
commit;
