-- 848 (2026-12-25): one more area of the private copy, `barra` (docs/infra/barra-d1.md): what the bar of every page shows of its own account. Needs 808 and 813.
--  bar_accounts: of each account, its photo and, if it has a professional profile, its number, its business name and whether it is verified. Never the
--  name of the person, an e-mail, a phone or an identity number. A photo or a name out of the ordinary is not sent (`whole` is false): that account
--  is asked about in the database.
-- It is area number 31: area_sync_pending (813) refused more than thirty. The rest of that function does not change.
-- No table changes, and nobody reads the view while BAR_D1_SYNC is off. Service role only. Undo: docs/infra/rollback/848_bar_copies.sql.
begin;
set local lock_timeout='5s';

create or replace function public.area_sync_pending(p_areas text[]) returns jsonb language plpgsql set search_path=public,pg_temp as $$
begin
 if p_areas is null or cardinality(p_areas)>60 then raise exception 'Invalid sync request' using errcode='22023';end if;
 update public.area_sync_state set read_at=clock_timestamp() where area=any(p_areas) and read_at<clock_timestamp()-interval '10 minutes' and read_at>clock_timestamp()-interval '2 days';
 return(select coalesce(jsonb_agg(a),'[]') from unnest(p_areas) a where not public.area_sync_active(a) or exists(select 1 from public.area_sync_log l where l.area=a));
end $$;

create view public.bar_accounts with(security_invoker=true) as
 select p.id,case when x.whole then p.avatar_url end avatar_url,r.id professional_id,case when x.whole then r.business_name end business_name,r.verification_status::text verification_status,x.whole
 from public.profiles p left join public.professionals r on r.profile_id=p.id
 cross join lateral(select coalesce(octet_length(p.avatar_url)<=2048,true) and coalesce(octet_length(r.business_name)<=1024,true) whole) x;
revoke all on public.bar_accounts from public,anon,authenticated,service_role;
grant select on public.bar_accounts to service_role;

insert into public.area_sync_tables(tbl,area,keys) values('bar_accounts','barra','{id}');
insert into public.area_sync_state(area) values('barra');

-- Like area_sync_note_view (814), and a professional profile that changes hands is noted for both accounts. `entry`: a new account is saved even if its
-- note fails; an account that the copy does not know is asked about in the database.
create function public.area_sync_note_bar() returns trigger language plpgsql security definer set search_path=public,pg_temp set lock_timeout='2s' as $$
begin
 if public.area_sync_active('barra') then
  insert into public.area_sync_log(area,tbl,k) select distinct 'barra','bar_accounts',jsonb_build_array(x.id)::text
  from unnest(array[case when tg_op<>'DELETE' then to_jsonb(new)->>tg_argv[0] end,case when tg_op<>'INSERT' then to_jsonb(old)->>tg_argv[0] end]) x(id) where x.id is not null;
 end if;
 return null;
exception when others then
 if tg_argv[1] is distinct from 'entry' then raise;end if;
 raise warning 'area_sync_note_bar: %',sqlerrm;
 return null;
end $$;
revoke all on function public.area_sync_note_bar() from public,anon,authenticated;

-- As in 846: nobody waits for this more than a moment. If a table is busy it lets go of both and tries again.
do $$ begin
 perform set_config('lock_timeout','300ms',true);
 for i in 1..40 loop
  begin
   create trigger area_sync_bar_insert after insert on public.profiles for each row execute function public.area_sync_note_bar('id','entry');
   create trigger area_sync_bar_update after update on public.profiles for each row when(old.avatar_url is distinct from new.avatar_url) execute function public.area_sync_note_bar('id');
   create trigger area_sync_bar_delete after delete on public.profiles for each row execute function public.area_sync_note_bar('id');
   create trigger area_sync_bar_insert after insert on public.professionals for each row execute function public.area_sync_note_bar('profile_id');
   create trigger area_sync_bar_update after update on public.professionals for each row when((old.profile_id,old.business_name,old.verification_status) is distinct from (new.profile_id,new.business_name,new.verification_status)) execute function public.area_sync_note_bar('profile_id');
   create trigger area_sync_bar_delete after delete on public.professionals for each row execute function public.area_sync_note_bar('profile_id');
   exit;
  exception when lock_not_available then
   if i=40 then raise;end if;
  end;
  perform pg_sleep(0.1+random()*0.2);
 end loop;
 perform set_config('lock_timeout','5s',true);
end $$;
notify pgrst,'reload schema';
commit;
