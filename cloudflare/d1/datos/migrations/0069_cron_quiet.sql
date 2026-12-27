-- The minute that asks the database every other time while nothing happens (docs/infra/tareas-con-una-pregunta.md, section 10). PRIVATE. Needs 0032. No person and nothing of a queue.
-- `quiet`: `off`, `compare` (it asks every minute, as before, and counts whether not asking would have been right) or `on`. Only a person changes it, and it counts from the next minute.
-- `written`: when somebody last sent something to the site. `rest:right`, `rest:late`: what comparing counted.
insert into cron_state(k,v) values('quiet','off'),('written','0'),('rest:right','0'),('rest:late','0') on conflict(k) do nothing;
