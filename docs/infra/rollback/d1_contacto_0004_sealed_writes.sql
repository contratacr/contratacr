-- Undo 0004 of the encrypted base (docs/infra/negocio-primero-d1.md). First both switches in 0, the variables empty, and `select count(*) from sealed_writes` in 0: what waits here is nowhere else.
drop table sealed_writes;
delete from contact_state where k like 'first:%';
