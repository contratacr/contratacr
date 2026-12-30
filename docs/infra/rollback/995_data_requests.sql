-- Undoes 995. Before: `solicitudes` in `base` (datos_areas, in D1) and nothing of it in `datos_espejo`.
begin;
set local lock_timeout='5s';
do $$ begin
 if exists(select 1 from public.datos_tablas where area='solicitudes' and cerrada) then raise exception 'This area is still in D1';end if;
end $$;
delete from public.datos_tablas where area='solicitudes';
delete from public.datos_versiones where tabla in('projects','proposals','request_whatsapp_backup');
drop function if exists public.request_choose(uuid,uuid,uuid);
notify pgrst,'reload schema';
commit;
