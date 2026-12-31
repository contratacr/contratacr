-- The jobs and their applications may be saved in D1 (docs/infra/puerta-de-datos-publicaciones.md). Here it only says that their area is there: nothing is closed until it goes.
-- What tells the copies goes on with what the mirror brings. The notices of an application do not: they are given with the decision, in D1.
-- Undo: docs/infra/rollback/994_data_jobs.sql.
begin;
set local lock_timeout='5s';
insert into public.datos_tablas(tabla,area,siguen) values('job_posts','empleos','{area_sync_note_view,area_sync_note,area_sync_note_row,contact_copy_mark,prof_sync_note_child}');
insert into public.datos_tablas(tabla,area,siguen) values('job_applications','empleos','{area_sync_note,area_sync_note_row}');
notify pgrst,'reload schema';
commit;
