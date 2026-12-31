-- The photos of the businesses may move to D1, the first part of their main data (docs/infra/puerta-de-datos.md). It moves nothing by itself. Needs 987 and 988. Undo: docs/infra/rollback/997_data_business_photos.sql.
begin;
set local lock_timeout='5s';
do $$ begin
 if to_regclass('public.datos_tablas') is null then raise exception 'Apply 987_data_door first';end if;
end $$;

insert into public.datos_tablas(tabla,area,siguen) values('dir_place_media','negocios','{area_sync_note,area_sync_note_row,area_sync_note_view,dir_sync_note_child}'),('dir_place_media_flags','negocios','{area_sync_note_view}');
insert into public.datos_tablas(tabla,area,compartida,parte,siguen) values('dir_field_provenance','negocios',true,'d.field=''media''','{area_sync_note_place,dir_sync_note_child}'),
 ('dir_place_actions','negocios',true,'d.input->>''mediaId'' is not null','{area_sync_note_view}'),('dir_moderation_log','negocios',true,'d.kind=''photo''','{area_sync_note_view,dir_sync_note_child}');
notify pgrst,'reload schema';
commit;
