-- The scheduled jobs that ask first whether there is work (docs/infra/tareas-con-una-pregunta.md). PRIVATE. No person and nothing of a queue.
-- `scope`: `off` or `all`. Only a person changes it: `off` makes every job do everything as before at once, without a deployment.
-- `whole:<task>`: when (milliseconds) that task last did everything without asking. It does so again every hour, whatever the answers say.
create table cron_state(k text primary key,v text not null) without rowid;
insert into cron_state(k,v) values('scope','off'),('whole:minute','0'),('whole:email','0'),('whole:meta','0');
