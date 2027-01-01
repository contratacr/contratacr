-- The opening hours of each professional (src/lib/datos/horario, docs/infra/puerta-de-datos.md).
create table datos_pro_appointment_schedules(owner_id text primary key,revision integer not null check(revision>0),duration_minutes integer not null check(duration_minutes between 15 and 480 and duration_minutes%15=0),weekly text not null,closed_dates text not null,special_hours text not null) without rowid;
create table datos_pro_appointment_schedule_actions(owner_id text not null,action_id text not null,input text not null,result text not null,primary key(owner_id,action_id)) without rowid;
insert into datos_areas(area) values('horario');
