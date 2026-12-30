-- Undoes 994. Before: `empleos` in `base` (datos_areas, in D1) and nothing of it in `datos_espejo`.
begin;
set local lock_timeout='5s';
do $$ begin
 if exists(select 1 from public.datos_tablas where area='empleos' and cerrada) then raise exception 'This area is still in D1';end if;
end $$;
delete from public.datos_tablas where area='empleos';
delete from public.datos_versiones where tabla in('job_posts','job_applications');
notify pgrst,'reload schema';
commit;
