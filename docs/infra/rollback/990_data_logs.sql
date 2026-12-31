-- Undoes 990 (docs/infra/puerta-de-datos.md). Before: `registros` in `base` (datos_areas, in D1) and nothing of it in `datos_espejo`.
begin;
set local lock_timeout='5s';
do $$ begin
 if exists(select 1 from public.datos_tablas where area='registros' and cerrada) then raise exception 'The area of the logs is still in D1';end if;
end $$;
delete from public.datos_tablas where area='registros';
drop function if exists public.datos_registros_de(uuid);
notify pgrst,'reload schema';
commit;
