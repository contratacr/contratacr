-- The businesses themselves may move to D1 with `negocios`: the place, its hours, its history, who manages it, its claims and what happened to each one (docs/infra/puerta-de-datos.md). It moves nothing by itself. Needs 987, 997 and 998.
-- With the places closed here (the area is in D1), the reviews that the mirror brings no longer sum the stars of a place: D1 does. When the places open again, all of them are summed again from the reviews that are here.
-- Not to be taken to D1 until the whole of the area is there. Undo: docs/infra/rollback/999_data_business_places.sql.
begin;
set local lock_timeout='5s';
do $$ begin
 if not exists(select 1 from public.datos_tablas where area='negocios' and tabla='dir_claim_uploads') then raise exception 'Apply 998_data_claim_documents first';end if;
 if exists(select 1 from public.datos_tablas where area='negocios' and cerrada) then raise exception 'The area is in D1: bring it back first';end if;
end $$;

insert into public.datos_tablas(tabla,area,siguen) values('dir_places','negocios','{area_sync_note,area_sync_note_row,area_sync_note_place,area_sync_note_view,area_sync_note_listing,dir_sync_note_place}'),
 ('dir_place_hours','negocios','{area_sync_note_place,dir_sync_note_child}'),('dir_place_history','negocios','{}'),('dir_place_managers','negocios','{area_sync_note,area_sync_note_row,dir_sync_note_child}'),
 ('dir_place_claims','negocios','{area_sync_note_view}'),('dir_place_claim_events','negocios','{}');
-- Its parts of the tables of the whole directory grow with everything that is written of a place (who says each datum, the receipts of dir_place_mutate), the changes of who manages it and the claims (a claim of a brand also carries `claimId`: it is not of this area).
update public.datos_tablas set parte='d.field in(''name'',''vertical'',''address'',''admin_areas'',''location'',''phone'',''website'',''email'',''attributes'',''hours'',''media'',''status'',''verification'')' where area='negocios' and tabla='dir_field_provenance';
update public.datos_tablas set parte='d.input->>''mediaId'' is not null or (d.input->>''userId'' is not null and d.input->>''placeId'' is not null) or (d.input->>''claimId'' is not null and d.input->>''brandSlug'' is null and (d.input->>''method'' is not null or d.result->>''sendsLeft'' is not null or d.result->>''verified'' is not null or d.result->>''verificationLevel'' is not null or d.result->>''placeStatus'' is not null)) or (d.input->>''placeId'' is not null and d.input->>''revision'' is not null and d.result->>''verificationLevel'' is not null) or d.result->>''expired'' is not null' where area='negocios' and tabla='dir_place_actions';
update public.datos_tablas set parte='d.kind in(''photo'',''claim'',''place'')' where area='negocios' and tabla='dir_moderation_log';

-- dir_reviews_aggregate (274) and, first, whether the places are closed. It runs as whoever writes the review, who does not read datos_tablas: the closing is seen by its trigger.
create or replace function public.dir_reviews_aggregate() returns trigger
language plpgsql security invoker set search_path=public,pg_temp as $$
declare pid uuid:=coalesce(new.place_id,old.place_id);
begin
 if exists(select 1 from pg_catalog.pg_trigger where tgrelid='public.dir_places'::regclass and tgname='datos_cerrada') then return null;end if;
 update public.dir_places p set rating_count=s.n,rating_avg=case when s.n=0 then null else s.avg end
 from(select count(*)::integer n,round(avg(r.rating)::numeric,2) avg from public.dir_reviews r where r.place_id=pid and r.moderation_status='published') s
 where p.id=pid and (p.rating_count is distinct from s.n or p.rating_avg is distinct from case when s.n=0 then null else s.avg end);
 return null;
end $$;
-- Back from D1, or a trip that was called off: a review that arrived meanwhile did not sum.
create or replace function public.dir_places_stars_again() returns trigger
language plpgsql security invoker set search_path=public,pg_temp as $$
begin
 update public.dir_places p set rating_count=s.n,rating_avg=s.avg
 from(select r.place_id,count(*) filter(where r.moderation_status='published')::integer n,round(avg(r.rating) filter(where r.moderation_status='published')::numeric,2) avg from public.dir_reviews r group by r.place_id) s
 where p.id=s.place_id and (p.rating_count is distinct from s.n or p.rating_avg is distinct from s.avg);
 return null;
end $$;
revoke all on function public.dir_places_stars_again() from public,anon,authenticated,service_role;
drop trigger if exists dir_places_stars_again on public.datos_tablas;
create trigger dir_places_stars_again after update of cerrada on public.datos_tablas for each row when (old.cerrada and not new.cerrada and new.tabla='dir_places') execute function public.dir_places_stars_again();
notify pgrst,'reload schema';
commit;
