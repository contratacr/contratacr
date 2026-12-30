-- The documents of the claims may move to D1 with `negocios` (docs/infra/puerta-de-datos.md). It moves nothing by itself. Needs 987 and 997. Undo: docs/infra/rollback/998_data_claim_documents.sql.
begin;
set local lock_timeout='5s';
do $$ begin
 if not exists(select 1 from public.datos_tablas where area='negocios') then raise exception 'Apply 997_data_business_photos first';end if;
end $$;

insert into public.datos_tablas(tabla,area) values('dir_claim_uploads','negocios');
notify pgrst,'reload schema';
commit;
