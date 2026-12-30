-- Undo 0008 of the encrypted base (docs/infra/resenas-sin-cuenta-primero-d1.md). First its switch in 0 and nothing of `guests` in `sealed_writes`.
delete from contact_state where k='first:guests' or k like 'first:guests\_%' escape '\';
