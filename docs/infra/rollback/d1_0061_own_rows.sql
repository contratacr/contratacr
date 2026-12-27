-- Undo 0061 of D1 (docs/infra/ficha-propia-d1.md): Supabase answers every reading of the own rows. First OWN_ROWS_D1_READ and OWN_ROWS_D1_SYNC in 0 and deployed.
drop table if exists own_row_stamps;
drop table if exists own_row_checks;
delete from copy_state where area='propia';
