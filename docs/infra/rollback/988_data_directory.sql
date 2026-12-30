-- Undoes 988. Only with every one of its areas in Supabase: never with one in D1.
begin;
do $$ declare src text;begin
 if exists(select 1 from public.datos_tablas where area in('preguntas','resenas','atributos') and cerrada) then raise exception 'An area is still in D1: bring it back first';end if;
 src:=pg_get_functiondef('public.dir_claims_end_with_account()'::regprocedure);
 src:=replace(src,' and (status,author_name_snapshot,body) is distinct from (''hidden'',nobody,gone)','');
 src:=replace(src,' and (moderation_status,author_name_snapshot,comment) is distinct from (''hidden'',nobody,gone)','');execute src;
end $$;
delete from public.datos_tablas where area in('preguntas','resenas','atributos');
commit;
