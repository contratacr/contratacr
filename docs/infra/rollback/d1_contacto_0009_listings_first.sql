-- Undo 0009 of the encrypted base (docs/infra/anuncios-primero-d1.md). First its switch in 0 and nothing of `listings` in `sealed_writes`.
delete from contact_state where k='first:listings' or k like 'first:listings\_%' escape '\';
