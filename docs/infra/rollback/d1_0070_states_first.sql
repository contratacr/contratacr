-- Undoes 0070 of D1. Before: `quotes` and `cases` in 0 and `select count(*) from pending_writes where area='estados'` in 0.
delete from first_actions where area='estados';
delete from refused_changes where part in('quotes','cases');
delete from copy_state where area='estados';
drop table quote_states;
drop table case_states;
