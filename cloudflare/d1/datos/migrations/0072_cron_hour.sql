-- The full round of each hour of the ten-minute jobs, answered by the copies that are already here (docs/infra/tareas-con-una-pregunta.md, section 11). PRIVATE. Needs 0032 and 0069.
-- No person and nothing of a queue. `hour`: `off`, `compare` (the round runs, as before, and it is counted whether leaving it out would have been right) or `on`. Only a person changes
-- it, and it counts from the next round. `hour:right`, `hour:wrong`: what comparing counted. The code writes `full:email` and `full:meta`: when each one last ran whole.
insert into cron_state(k,v) values('hour','off'),('hour:right','0'),('hour:wrong','0') on conflict(k) do nothing;
