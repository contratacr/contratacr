-- Daily summary of the visit and click counters that live in Durable Objects (docs/infra/contadores-do.md), for the panel and
-- to go back to the database. Only totals: no person, device or address.
create table activity_daily(kind text not null,item text not null,day text not null,metric text not null,count integer not null,primary key(kind,item,day,metric)) without rowid;
create index activity_daily_day on activity_daily(kind,day);
create table activity_state(k text primary key,v text not null) without rowid;
-- What a comparison found different, and set to the database's figure. Kept 30 days.
create table activity_diff(day text not null,kind text not null,item text not null,metric text not null,source integer not null,object integer not null,at text not null,primary key(day,kind,item,metric)) without rowid;
