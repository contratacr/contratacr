-- 918 (2026-12-27): one more area of the private copy, `propia` (docs/infra/ficha-propia-d1.md): whether the account row and the professional row of a person
-- changed since their browser read them. Needs 808, 813 and 848 (more than thirty areas).
--  own_row_stamps: of each account, one mark that is another one after any change of either row. It is made of the number of the account and of the two
--  transactions that wrote the rows last: nothing of what they say, so no name, phone, e-mail, address or identity number can be known from it.
-- No table changes, and nobody reads the view while OWN_ROWS_D1_SYNC is off. Service role only. Undo: docs/infra/rollback/918_own_row_stamps.sql.
begin;
set local lock_timeout='5s';

create view public.own_row_stamps with(security_invoker=true) as
 select p.id,md5(concat_ws(':',p.id,p.xmin,r.id,r.xmin)) rev from public.profiles p left join public.professionals r on r.profile_id=p.id;
revoke all on public.own_row_stamps from public,anon,authenticated,service_role;
grant select on public.own_row_stamps to service_role;

insert into public.area_sync_tables(tbl,area,keys) values('own_row_stamps','propia','{id}');
insert into public.area_sync_state(area) values('propia');

-- Like area_sync_note_bar (848), for every change: the mark is another one also when no value changed. `entry`: a new account is saved even if its note fails;
-- an account that the copy does not know is read from the database.
create function public.area_sync_note_own() returns trigger language plpgsql security definer set search_path=public,pg_temp set lock_timeout='2s' as $$
begin
 if public.area_sync_active('propia') then
  insert into public.area_sync_log(area,tbl,k) select distinct 'propia','own_row_stamps',jsonb_build_array(x.id)::text
  from unnest(array[case when tg_op<>'DELETE' then to_jsonb(new)->>tg_argv[0] end,case when tg_op<>'INSERT' then to_jsonb(old)->>tg_argv[0] end]) x(id) where x.id is not null;
 end if;
 return null;
exception when others then
 if tg_argv[1] is distinct from 'entry' then raise;end if;
 raise warning 'area_sync_note_own: %',sqlerrm;
 return null;
end $$;
revoke all on function public.area_sync_note_own() from public,anon,authenticated;

-- As in 846 and 848: nobody waits for this more than a moment. If a table is busy it lets go of both and tries again.
do $$ begin
 perform set_config('lock_timeout','300ms',true);
 for i in 1..40 loop
  begin
   create trigger area_sync_own_insert after insert on public.profiles for each row execute function public.area_sync_note_own('id','entry');
   create trigger area_sync_own_change after update or delete on public.profiles for each row execute function public.area_sync_note_own('id');
   create trigger area_sync_own_change after insert or update or delete on public.professionals for each row execute function public.area_sync_note_own('profile_id');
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
