-- Undo 0010 of the encrypted base (docs/infra/equipo-primero-d1.md). First its switch in 0 and nothing of `team` in `sealed_writes`.
delete from contact_state where k='first:team' or k like 'first:team\_%' escape '\';
