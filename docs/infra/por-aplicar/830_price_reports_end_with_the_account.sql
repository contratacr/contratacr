-- 830 (2026-12-25): the price reports of a person no longer keep their identifier when the account is deleted (docs/infra/precios-d1.md, section 6).
--  * price_observations: who reported, and who wrote it (the same person), become a mark that belongs to nobody. The price, its state and its dates stay.
--    One mark for each product and place: two reports of one person are still one person when the reports that agree are counted, and nothing
--    joins their reports of different places. It is a uuid of version 8; the accounts are of version 4.
--  * price_actions: the receipts of those reports, the same way.
-- What the team decided stays. No row is deleted, and both tables refuse any other change, as before.
-- It is one more part of 819: if it fails, the account is deleted anyway and it is tried again. Accounts deleted before are not touched: the document
-- says how to count them and how to include them.
-- After 819. With the copies of 829, the queue of the team is copied again. It waits here until it is applied; then it moves to supabase/migrations.
-- Undo: docs/infra/rollback/830_price_reports_end_with_the_account.sql
begin;
set local lock_timeout='5s';

create or replace function public.price_observation_guard() returns trigger
language plpgsql security invoker set search_path=public,pg_temp as $$
declare i public.price_items;moderation_cols text[]:=array['moderation_status','confidence','moderated_by','moderated_at','moderation_note','superseded_by'];
begin
 select * into i from public.price_items where id=new.item_id;
 if tg_op='INSERT' then
  -- Decreto 36868-S: prescription medicine prices are never stored, so they can never be public.
  if i.rx_required then raise exception 'Prescription medicine prices are never public' using errcode='23514',hint='price_rx_not_public';end if;
  if i.kind='fuel' and new.source_kind<>'official_aresep' then raise exception 'Fuel prices are national (ARESEP)' using errcode='23514';end if;
  if new.source_kind='official_aresep' and i.kind not in('fuel','lpg') then raise exception 'ARESEP prices only for fuel and LPG' using errcode='23514';end if;
  new.stale_after:=public.price_stale_after(new.source_kind,i.kind,case when new.source_kind='official_aresep' then new.valid_from else new.observed_at end,new.valid_to);
  new.created_at:=clock_timestamp();
  return new;
 end if;
 -- 830: whoever reported it deleted their account. Only their identifier changes, for a mark, and only once.
 if new.reporter_id is distinct from old.reporter_id and old.reporter_id is not null and new.actor_id=new.reporter_id and substr(new.reporter_id::text,15,1)='8' and substr(old.reporter_id::text,15,1)<>'8'
  and (to_jsonb(new)-'{reporter_id,actor_id}'::text[])=(to_jsonb(old)-'{reporter_id,actor_id}'::text[]) and not exists(select 1 from public.profiles p where p.id=old.reporter_id) then return new;end if;
 if (to_jsonb(new)-moderation_cols) is distinct from (to_jsonb(old)-moderation_cols) then
  raise exception 'Price observations are append-only' using errcode='23514';end if;
 if new.moderation_status<>old.moderation_status and not(
   (old.moderation_status='pending' and new.moderation_status in('published','rejected'))
   or (old.moderation_status='published' and new.moderation_status in('rejected','superseded'))) then
  raise exception 'Invalid moderation transition' using errcode='23514';end if;
 if new.confidence<>old.confidence and not(old.confidence='community' and new.confidence='community_verified') then
  raise exception 'Invalid confidence change' using errcode='23514';end if;
 if new.moderation_status='published' and i.rx_required then
  raise exception 'Prescription medicine prices are never public' using errcode='23514',hint='price_rx_not_public';end if;
 return new;
end $$;
create or replace function public.price_actions_guard() returns trigger
language plpgsql security invoker set search_path=public,pg_temp as $$
begin
 -- Only the receipt of a report whose account was deleted, and only whose it is.
 if tg_op='UPDATE' then
  if old.input->>'sourceKind'='user_report' and substr(new.actor_id::text,15,1)='8' and substr(old.actor_id::text,15,1)<>'8' and (new.action_id,new.input,new.result,new.created_at)=(old.action_id,old.input,old.result,old.created_at)
   and not exists(select 1 from public.profiles p where p.id=old.actor_id) then return new;end if;
 end if;
 raise exception 'Price receipts, events and observations are append-only' using errcode='23514';
end $$;
drop trigger if exists price_actions_immutable on public.price_actions;
create trigger price_actions_immutable before update or delete on public.price_actions for each row execute function public.price_actions_guard();

create or replace function public.dir_account_erase_prices(p_user uuid) returns void
language plpgsql security invoker set search_path=public,pg_temp as $$
-- The key is not kept, so nobody can make the marks again from the account.
declare key text:=gen_random_uuid()::text||gen_random_uuid()::text;
begin
 if exists(select 1 from public.profiles where id=p_user) then raise exception 'The account still exists' using errcode='23514';end if;
 update public.price_observations o set reporter_id=m.mark,actor_id=m.mark
  from(select x.id,overlay(overlay(md5(key||x.item_id::text||coalesce(x.place_id::text,'')) placing '8' from 13) placing 'a' from 17)::uuid mark from public.price_observations x where x.reporter_id=p_user) m where o.id=m.id;
 update public.price_actions a set actor_id=overlay(overlay(md5(key||a.action_id::text) placing '8' from 13) placing 'a' from 17)::uuid where a.actor_id=p_user and a.input->>'sourceKind'='user_report';
end $$;
create or replace function public.dir_account_erase(p_user uuid) returns integer
language plpgsql security invoker set search_path=public,pg_temp as $$
declare piece text;n integer:=0;
begin
 if exists(select 1 from public.profiles where id=p_user) then raise exception 'The account still exists' using errcode='23514';end if;
 foreach piece in array array['listings','buyer_requests','flags','photos','drafts','prices'] loop
  begin
   execute format('select public.%I($1)','dir_account_erase_'||piece) using p_user;
   delete from public.dir_account_leftovers l where l.profile_id=p_user and l.part=piece;
  exception when others then
   n:=n+1;raise warning 'dir_account_erase %: %',piece,sqlstate;
   insert into public.dir_account_leftovers values(p_user,piece,sqlstate) on conflict on constraint dir_account_leftovers_pkey do update set code=excluded.code,at=clock_timestamp();
  end;
 end loop;
 return n;
end $$;
revoke all on function public.dir_account_erase_prices(uuid),public.dir_account_erase(uuid),public.price_actions_guard(),public.price_observation_guard() from public,anon,authenticated,service_role;

-- With the copies of 829: the mark that tells two reports apart is made from who reported, so it changes too.
do $$begin
 if exists(select 1 from pg_trigger where tgname='area_sync_price_report_queue_update' and tgrelid='public.price_observations'::regclass) then
  drop trigger area_sync_price_report_queue_update on public.price_observations;
  create trigger area_sync_price_report_queue_update after update on public.price_observations for each row
   when((old.moderation_status,old.confidence,old.reporter_id) is distinct from (new.moderation_status,new.confidence,new.reporter_id)) execute function public.area_sync_note_view('price_report_queue','id');
 end if;
end $$;
notify pgrst,'reload schema';
commit;
