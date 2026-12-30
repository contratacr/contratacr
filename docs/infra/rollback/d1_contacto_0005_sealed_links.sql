-- Undo 0005 of the encrypted base (docs/infra/reservas-primero-d1.md). First every part with a link in 0 and nothing of them in `sealed_writes`.
drop index if exists sealed_writes_link;
alter table sealed_writes drop column link;
alter table sealed_writes drop column told;
alter table sealed_writes drop column arrived;
delete from contact_state where k='first:reservations' or k like 'first:reservations\_%' escape '\';
