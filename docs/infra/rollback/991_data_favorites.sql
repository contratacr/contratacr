-- Undoes 991 (docs/infra/puerta-de-datos.md). Before: `favoritos`, `instagram`, `costos` `horario` and `precios` in `base` (datos_areas, in D1) and nothing of it in `datos_espejo`.
begin;
set local lock_timeout='5s';
do $$ begin
 if exists(select 1 from public.datos_tablas where area='favoritos' and cerrada) then raise exception 'The area of what people save is still in D1';end if;
 if exists(select 1 from public.datos_tablas where area='instagram' and cerrada) then raise exception 'The area of Instagram is still in D1';end if;
 if exists(select 1 from public.datos_tablas where area='costos' and cerrada) then raise exception 'The area of costs is still in D1';end if;
 if exists(select 1 from public.datos_tablas where area='horario' and cerrada) then raise exception 'The area of the opening hours is still in D1';end if;
 if exists(select 1 from public.datos_tablas where area='precios' and cerrada) then raise exception 'The area of prices is still in D1';end if;
end $$;
drop trigger if exists a_datos_guardados_borrado on public.saved_items;
drop function if exists public.datos_guardados_borrado();
delete from public.datos_tablas where area in('favoritos','instagram','costos','horario','precios');
notify pgrst,'reload schema';
commit;
