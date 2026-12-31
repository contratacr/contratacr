-- Undoes 996. Only with `vitrina` in Supabase: never with it in D1.
begin;
do $$ begin
 if exists(select 1 from public.datos_tablas where area='vitrina' and cerrada) then raise exception 'The area is still in D1: bring it back first';end if;
end $$;
delete from public.datos_tablas where area='vitrina';
drop function public.dir_account_draft_places(uuid);
notify pgrst,'reload schema';
commit;
