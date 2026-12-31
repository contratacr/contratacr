-- The bulk loads of the directory may move to D1 with the rest of `negocios`: the batches and their rows (docs/infra/puerta-de-datos.md). It moves nothing by itself. Needs 987 only, so its number (of the
-- range of this agent) may come before 997 to 999. Undo: docs/infra/rollback/989_data_imports.sql.
begin;
set local lock_timeout='5s';
do $$ begin
 if to_regclass('public.datos_tablas') is null then raise exception 'Apply 987_data_door first';end if;
 if exists(select 1 from public.datos_tablas where area='negocios' and cerrada) then raise exception 'The area is in D1: bring it back first';end if;
end $$;
insert into public.datos_tablas(tabla,area) values('dir_import_batches','negocios'),('dir_import_rows','negocios'),('dir_import_extra_batches','negocios'),('dir_import_extra_rows','negocios') on conflict do nothing;
notify pgrst,'reload schema';
commit;
