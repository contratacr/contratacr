-- 991 (2026-12-31): what each person saves can be saved in D1 (docs/infra/puerta-de-datos.md, src/lib/datos/favoritos). Needs 987. Off: nothing is closed until datos_areas says so.
--  * What tells the copy (831) and, on saved_professionals, the record of actions go on with what the mirror brings.
--  * The deletion of an account takes here what was saved of its jobs and promotions, by others and by itself (account_deletion_refs, 993; finalize_account_deletion, 166). With the area in D1 the engine takes
--    those out, so those statements skip them instead of failing on a closed table. Only jobs and promotions, only during a deletion, and nothing while the table is open.
-- Undo: docs/infra/rollback/991_data_favorites.sql.
begin;
set local lock_timeout='5s';
insert into public.datos_tablas(tabla,area,siguen) values('saved_items','favoritos','{area_sync_note_view,datos_guardados_borrado}'),('saved_professionals','favoritos','{area_sync_note_view,audit_user_row_change}');
-- Also here (no number is left before 1000): the Instagram connection and what was brought from it (src/lib/datos/instagram). Only the site writes them, and nothing of Postgres does.
insert into public.datos_tablas(tabla,area) values('instagram_connections','instagram'),('instagram_media_imports','instagram');
-- And what ContrataCR costs (src/lib/datos/costos): only the site writes it. What tells the copy (822) goes on with what the mirror brings.
insert into public.datos_tablas(tabla,area,siguen) values('admin_cost_services','costos','{area_sync_note}'),('admin_cost_entries','costos','{area_sync_note}');
-- And the opening hours (src/lib/datos/horario): the site and the Pro calendar write them. The trigger that copies them to professionals.work_hours (630, 740) goes on with what the mirror brings.
insert into public.datos_tablas(tabla,area,siguen) values('pro_appointment_schedules','horario','{sync_professional_work_hours}');
insert into public.datos_tablas(tabla,area) values('pro_appointment_schedule_actions','horario');
-- And the prices (src/lib/datos/precios). Only what writes them goes: every reading stays here, over the mirror. The stores and the rules of how long a price lasts only change with a migration: they are not
-- of the area. What tells the copies (829, 919) and the search (dir_sync) goes on with what the mirror brings.
insert into public.datos_tablas(tabla,area,siguen) values('price_item_groups','precios','{}'),('price_items','precios','{area_sync_note,area_sync_note_row}'),('price_catalog','precios','{area_sync_note,area_sync_note_row}'),
 ('price_offers_current','precios','{area_sync_note,area_sync_note_row}'),('price_observations','precios','{area_sync_note_view,dir_sync_note_child}'),('price_actions','precios','{}'),('price_moderation_events','precios','{}'),
 ('price_import_batches','precios','{}'),('price_import_rows','precios','{}'),('service_price_observations','precios','{}');
insert into public.datos_tablas(tabla,area,compartida,parte,siguen) values('dir_place_actions','precios',true,'d.input->>''observationId'' is not null','{area_sync_note_view}'),('dir_moderation_log','precios',true,'d.kind in(''price'')','{area_sync_note_view,dir_sync_note_child}');
create function public.datos_guardados_borrado() returns trigger language plpgsql security definer set search_path='' as $$
declare quien text:=coalesce(current_setting('app.account_deletion_user_id',true),'');
begin
 if quien<>'' and coalesce(current_setting('datos.espejo',true),'')<>'1'
  and exists(select 1 from public.datos_tablas y where y.tabla='saved_items' and y.cerrada) then return null;end if;
 return old;
end $$;
revoke all on function public.datos_guardados_borrado() from public,anon,authenticated,service_role;
-- Its name sorts before `datos_cerrada`: it is asked first.
create trigger a_datos_guardados_borrado before delete on public.saved_items for each row when(old.item_type in('job','offer')) execute function public.datos_guardados_borrado();
notify pgrst,'reload schema';
commit;
