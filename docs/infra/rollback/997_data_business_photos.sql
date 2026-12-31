-- Undoes 997. Only with `negocios` in Supabase: never with it in D1.
begin;
do $$ begin
 if exists(select 1 from public.datos_tablas where area='negocios' and cerrada) then raise exception 'The area is still in D1: bring it back first';end if;
end $$;
delete from public.datos_tablas where area='negocios';
notify pgrst,'reload schema';
commit;
