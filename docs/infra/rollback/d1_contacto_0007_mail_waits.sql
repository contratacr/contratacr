-- Undo 0007 of the encrypted base (docs/infra/correo-do.md, section 8). First its switch in 0 and nothing of `mail` in `sealed_writes`.
delete from contact_state where k='first:mail';
