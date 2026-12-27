-- Undo 0069 of D1: the minute asks every time again. Nothing waits for it.
delete from cron_state where k in('quiet','written','still','rest:right','rest:late');
