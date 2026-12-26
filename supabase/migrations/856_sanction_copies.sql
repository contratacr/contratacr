-- 856 (2026-12-26): one more area of the private copy, `sanciones` (docs/infra/sanciones-d1.md): who and what is under a sanction now, so that D1 never
-- accepts what the database would refuse. Needs 261, 808, 813 and 848 (it is area number 34).
--  sanctioned_accounts: of each account with a restriction or a suspended profile, until when, and whether it is suspended. Never the reason, who decided or a report.
--  held_content: what was withdrawn, by kind and number. Never the reason, its owner or how it was.
-- The rules do not change: 261 refuses in the database as always. No table changes, and nobody reads the views while SANCTIONS_D1_SYNC is off.
-- Service role only. Undo: docs/infra/rollback/856_sanction_copies.sql.
begin;
set local lock_timeout='5s';
do $$ begin
 if (select prosrc from pg_proc where oid='public.area_sync_pending(text[])'::regprocedure) !~ '>60' then raise exception 'Apply 848 first';end if;
end $$;

create view public.sanctioned_accounts with(security_invoker=true) as
 select p.id,r.expires_at as until,x.banned from public.profiles p left join public.moderation_restrictions r on r.user_id=p.id
 cross join lateral(select exists(select 1 from public.professionals b where b.profile_id=p.id and b.is_banned) banned) x where r.user_id is not null or x.banned;
create view public.held_content with(security_invoker=true) as select h.target_type as kind,h.target_id as id from public.moderation_holds h where h.active;
revoke all on public.sanctioned_accounts,public.held_content from public,anon,authenticated,service_role;
grant select on public.sanctioned_accounts,public.held_content to service_role;

insert into public.area_sync_tables(tbl,area,keys) values('sanctioned_accounts','sanciones','{id}'),('held_content','sanciones','{kind,id}');
insert into public.area_sync_state(area) values('sanciones');

-- The view, and the columns that make its key. A sanction without its note is not saved: one must never go unseen.
create function public.area_sync_note_sanction() returns trigger language plpgsql security definer set search_path=public,pg_temp set lock_timeout='2s' as $$
begin
 if public.area_sync_active('sanciones') then
  insert into public.area_sync_log(area,tbl,k) select distinct 'sanciones',tg_argv[0],(select jsonb_agg(v.j->x.c order by x.n) from unnest(tg_argv[1:]) with ordinality x(c,n))::text
  from(values(case when tg_op<>'DELETE' then to_jsonb(new) end),(case when tg_op<>'INSERT' then to_jsonb(old) end)) v(j) where v.j is not null;
 end if;
 return null;
end $$;
revoke all on function public.area_sync_note_sanction() from public,anon,authenticated;

-- As in 846: nobody waits for this more than a moment. If a table is busy it lets go of all and tries again.
do $$ begin
 perform set_config('lock_timeout','300ms',true);
 for i in 1..40 loop
  begin
   create trigger area_sync_sanction after insert or update or delete on public.moderation_restrictions for each row execute function public.area_sync_note_sanction('sanctioned_accounts','user_id');
   create trigger area_sync_sanction after insert or update or delete on public.moderation_holds for each row execute function public.area_sync_note_sanction('held_content','target_type','target_id');
   create trigger area_sync_sanction_insert after insert on public.professionals for each row when(new.is_banned) execute function public.area_sync_note_sanction('sanctioned_accounts','profile_id');
   create trigger area_sync_sanction_update after update on public.professionals for each row when((old.profile_id,old.is_banned) is distinct from (new.profile_id,new.is_banned)) execute function public.area_sync_note_sanction('sanctioned_accounts','profile_id');
   create trigger area_sync_sanction_delete after delete on public.professionals for each row when(old.is_banned) execute function public.area_sync_note_sanction('sanctioned_accounts','profile_id');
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
