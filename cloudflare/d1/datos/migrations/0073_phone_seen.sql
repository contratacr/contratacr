-- A phone that Supabase already recorded today is not recorded again each time the application starts (docs/infra/push-directo.md, last section).
-- phone_seen: one row for each installation, the last account that recorded it. Nothing of anybody can be read here: `t` (the installation), `u` (the account) and `s` (what was
-- recorded: account, installation, platform, version and language) are keyed marks that only the server can make. `day`: of UTC, as the copies count it. Two days at most.
create table phone_seen(t text primary key,u text not null,s text not null,day text not null) without rowid;
create index phone_seen_u on phone_seen(u,day);
create index phone_seen_day on phone_seen(day);
-- `off`: it keeps noting but is not believed, and each start is recorded in Supabase as always. Only a person changes it. It also needs PHONE_SEEN_D1=1.
create table phone_seen_state(k text primary key,v text not null check(v in('off','on'))) without rowid;
insert into phone_seen_state(k,v) values('scope','off');
