-- The businesses themselves may move to D1 with `negocios`: the place, its hours, its history, who manages it, its claims and what happened to each one (docs/infra/puerta-de-datos.md). It moves nothing by itself. Needs 987, 997 and 998.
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
-- Its parts of the tables of the whole directory grow with the verification of a place, the changes of who manages it and the claims (a claim of a brand also carries `claimId`: it is not of this area).
update public.datos_tablas set parte='d.field in(''media'',''verification'')' where area='negocios' and tabla='dir_field_provenance';
update public.datos_tablas set parte='d.input->>''mediaId'' is not null or (d.input->>''userId'' is not null and d.input->>''placeId'' is not null) or (d.input->>''claimId'' is not null and d.input->>''brandSlug'' is null and (d.input->>''method'' is not null or d.result->>''sendsLeft'' is not null or d.result->>''verified'' is not null or d.result->>''verificationLevel'' is not null)) or d.result->>''expired'' is not null' where area='negocios' and tabla='dir_place_actions';
update public.datos_tablas set parte='d.kind in(''photo'',''claim'')' where area='negocios' and tabla='dir_moderation_log';
notify pgrst,'reload schema';
commit;
