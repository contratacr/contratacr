-- Undo 0063 of D1: those routes ask the accounts server again. Nothing waits here.
delete from copy_state where area='sesiones' and k='doors';
