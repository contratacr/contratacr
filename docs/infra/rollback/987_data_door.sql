-- Undoes 987 (docs/infra/puerta-de-datos.md). Before: every area in `base` (datos_areas, in D1) and nothing in `datos_espejo`: with an area still in D1, its last changes would be only there.
begin;
set local lock_timeout='5s';
do $$ declare t text;begin
 for t in select tgrelid::regclass::text from pg_trigger where tgname='datos_cerrada' loop raise exception 'The area of % is still in D1',t;end loop;
end $$;
drop function if exists public.datos_cerrar(text,boolean,bigint),public.datos_abiertas(jsonb),public.datos_permisos(),public.datos_espejo(jsonb,bigint),public.datos_cerrada(),public.datos_triggers(text,boolean);
drop table if exists public.datos_tablas,public.datos_versiones,public.datos_viajes;
notify pgrst,'reload schema';
commit;
