-- Undoes 999. Only with `negocios` in Supabase: never with it in D1.
begin;
do $$ begin
 if exists(select 1 from public.datos_tablas where area='negocios' and cerrada) then raise exception 'The area is still in D1: bring it back first';end if;
end $$;
delete from public.datos_tablas where area='negocios' and tabla in('dir_places','dir_place_hours','dir_place_history','dir_place_managers','dir_place_claims','dir_place_claim_events','dir_place_phone_checks','dir_place_permits','dir_reports');
update public.datos_tablas set parte='d.kind=''photo''' where area='negocios' and tabla='dir_moderation_log';
update public.datos_tablas set parte='d.field=''media''' where area='negocios' and tabla='dir_field_provenance';
update public.datos_tablas set parte='d.input->>''mediaId'' is not null' where area='negocios' and tabla='dir_place_actions';
do $$ begin
 if exists(select 1 from public.datos_tablas where area='buzon' and cerrada) then raise exception 'The area is still in D1: bring it back first';end if;
 if to_regclass('public.dir_place_thread_messages') is not null then drop trigger if exists zz_dir_place_mirror_notice on public.dir_place_thread_messages;end if;
end $$;
delete from public.datos_tablas where area='buzon';
drop function if exists public.dir_place_mirror_notice();
drop trigger if exists dir_places_stars_again on public.datos_tablas;
drop function if exists public.dir_places_stars_again();
-- As 274 left it.
create or replace function public.dir_reviews_aggregate() returns trigger
language plpgsql security invoker set search_path=public,pg_temp as $$
declare pid uuid:=coalesce(new.place_id,old.place_id);
begin
 update public.dir_places p set rating_count=s.n,rating_avg=case when s.n=0 then null else s.avg end
 from(select count(*)::integer n,round(avg(r.rating)::numeric,2) avg from public.dir_reviews r where r.place_id=pid and r.moderation_status='published') s
 where p.id=pid and (p.rating_count is distinct from s.n or p.rating_avg is distinct from case when s.n=0 then null else s.avg end);
 return null;
end $$;
notify pgrst,'reload schema';
-- As 819 left it.
create or replace function public.dir_account_erase_drafts(p_user uuid) returns void
language plpgsql security invoker set search_path=public,pg_temp as $$
declare p public.dir_places;d uuid;was jsonb;aid uuid;
begin
 for d in select distinct c.place_id from public.dir_place_claims c join public.dir_places x on x.id=c.place_id
   where (c.claimant_id=p_user or exists(select 1 from public.dir_place_managers m where m.place_id=c.place_id and m.user_id=p_user) and not exists(select 1 from public.profiles u where u.id=c.claimant_id)) and (c.method='owner_created' or c.self_signup) and x.status in('draft','hidden','removed') and x.name<>'Cuenta eliminada' order by 1 loop
  perform pg_advisory_xact_lock(hashtextextended('dir-place:'||d::text,0));
  select * into p from public.dir_places where id=d for update;
  continue when p.status='published' or exists(select 1 from public.dir_place_history h where h.place_id=d and (h.after->>'status' in('published','closed_permanently') or h.before->>'status' in('published','closed_permanently')))
   or exists(select 1 from public.dir_place_managers m where m.place_id=d and m.status='active' and m.user_id<>p_user)
   or exists(select 1 from public.dir_place_claims c where c.place_id=d and c.claimant_id<>p_user and c.status in('open','code_sent'));
  was:=public.dir_place_snapshot(d);aid:=gen_random_uuid();
  delete from public.dir_place_hours where place_id=d;
  delete from public.dir_place_about where place_id=d;
  update public.dir_places set status='removed',name='Cuenta eliminada',slug='eliminado-'||replace(aid::text,'-',''),admin_area_3=null,locality=null,address_line=null,lat=null,lng=null,location_precision='unknown',
   phone=null,website=null,email=null,attributes='{}',revision=revision+1,updated_at=clock_timestamp() where id=d returning * into p;
  if was->>'status'<>'removed' then
   insert into public.dir_field_provenance(place_id,field,source_id,source_ref,action_id) values(d,'status','contratacr','account-deleted',aid);end if;
  insert into public.dir_place_history(place_id,action_id,actor_id,action,revision,before,after) values(d,aid,p_user,'status',p.revision,was,public.dir_place_snapshot(d));
  update public.dir_place_order_links set channel=null,value=null,revision=revision+1,updated_at=clock_timestamp() where place_id=d and channel is not null;
  update public.dir_place_order_link_history set channel=null,value=null where place_id=d and channel is not null;
  -- The receipts of whoever changed it, by its history; those of the person, by the business they name.
  update public.dir_place_actions a set input=public.dir_receipt_without_place(a.input),result=public.dir_receipt_without_place(a.result)
   from(select actor_id,action_id from public.dir_place_history where place_id=d union select actor_id,action_id from public.dir_place_actions where actor_id=p_user and input->>'placeId'=d::text) k
   where a.actor_id=k.actor_id and a.action_id=k.action_id and a.input->>'placeId'=d::text;
  update public.dir_place_history set before=public.dir_snapshot_without_place(before),after=public.dir_snapshot_without_place(after) where place_id=d;
 end loop;
end $$;
commit;
