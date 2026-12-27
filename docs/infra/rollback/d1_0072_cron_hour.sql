-- Undo 0072 of D1: every hour each round runs whole again. Nothing waits for it.
delete from cron_state where k in('hour','hour:right','hour:wrong','full:email','full:meta');
