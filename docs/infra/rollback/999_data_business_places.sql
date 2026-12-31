-- Undoes 999. Only with `negocios` in Supabase: never with it in D1.
begin;
do $$ begin
 if exists(select 1 from public.datos_tablas where area='negocios' and cerrada) then raise exception 'The area is still in D1: bring it back first';end if;
end $$;
delete from public.datos_tablas where area='negocios' and tabla in('dir_places','dir_place_hours','dir_place_history','dir_place_managers','dir_place_claims','dir_place_claim_events');
update public.datos_tablas set parte='d.kind=''photo''' where area='negocios' and tabla='dir_moderation_log';
update public.datos_tablas set parte='d.field=''media''' where area='negocios' and tabla='dir_field_provenance';
update public.datos_tablas set parte='d.input->>''mediaId'' is not null' where area='negocios' and tabla='dir_place_actions';
notify pgrst,'reload schema';
commit;
