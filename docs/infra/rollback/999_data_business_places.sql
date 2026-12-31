-- Undoes 999. Only with `negocios` in Supabase: never with it in D1.
begin;
do $$ begin
 if exists(select 1 from public.datos_tablas where area='negocios' and cerrada) then raise exception 'The area is still in D1: bring it back first';end if;
end $$;
delete from public.datos_tablas where area='negocios' and tabla in('dir_places','dir_place_hours','dir_place_history','dir_place_managers','dir_place_claims','dir_place_claim_events');
update public.datos_tablas set parte='d.kind=''photo''' where area='negocios' and tabla='dir_moderation_log';
update public.datos_tablas set parte='d.field=''media''' where area='negocios' and tabla='dir_field_provenance';
update public.datos_tablas set parte='d.input->>''mediaId'' is not null' where area='negocios' and tabla='dir_place_actions';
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
commit;
