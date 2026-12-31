-- 990 (2026-12-31): the errors and the record of actions can be saved in D1 (docs/infra/puerta-de-datos.md, src/lib/datos/registros). Needs 987. Off: nothing is closed until datos_areas says so.
--  * client_errors is closed with the area; the trigger that tells its copy (808) goes on with what the mirror brings.
--  * user_action_audit is shared and never closed: only the rows of the site (they say their request) go through D1. The triggers and the deletion of an account go on writing theirs here.
-- Undo: docs/infra/rollback/990_data_logs.sql.
begin;
set local lock_timeout='5s';
insert into public.datos_tablas(tabla,area,siguen) values('client_errors','registros','{area_sync_note}');
insert into public.datos_tablas(tabla,area,compartida,parte) values('user_action_audit','registros',true,'d.request_method is not null');
notify pgrst,'reload schema';
commit;
