-- Undo 0006 of the encrypted base (docs/infra/soporte-primero-d1.md). First its switch in 0 and nothing of `support` in `sealed_writes`.
delete from contact_state where k='first:support' or k like 'first:support\_%' escape '\';
