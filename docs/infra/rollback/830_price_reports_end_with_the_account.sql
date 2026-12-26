-- Undo 830, before the undo of 829 and of 819. What was already erased does not come back: the marks stay, and every rule accepts them.
begin;
set local lock_timeout='5s';
create or replace function public.dir_account_erase(p_user uuid) returns integer
language plpgsql security invoker set search_path=public,pg_temp as $$
declare piece text;n integer:=0;
begin
 if exists(select 1 from public.profiles where id=p_user) then raise exception 'The account still exists' using errcode='23514';end if;
 foreach piece in array array['listings','buyer_requests','flags','photos','drafts'] loop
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
drop function if exists public.dir_account_erase_prices(uuid);
delete from public.dir_account_leftovers where part='prices';
drop trigger if exists price_actions_immutable on public.price_actions;
create trigger price_actions_immutable before update or delete on public.price_actions for each row execute function public.price_immutable();
drop function if exists public.price_actions_guard();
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
do $$begin
 if exists(select 1 from pg_trigger where tgname='area_sync_price_report_queue_update' and tgrelid='public.price_observations'::regclass) then
  drop trigger area_sync_price_report_queue_update on public.price_observations;
  create trigger area_sync_price_report_queue_update after update on public.price_observations for each row
   when((old.moderation_status,old.confidence) is distinct from (new.moderation_status,new.confidence)) execute function public.area_sync_note_view('price_report_queue','id');
 end if;
end $$;
notify pgrst,'reload schema';
commit;
