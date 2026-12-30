-- For what somebody saved first and has a private link, with or without an account (docs/infra/reservas-primero-d1.md). `link`: the hash of that link, which Supabase also keeps; the link itself is
-- nowhere. `told`: it was refused and they already know; it stays, sealed, only so that its link goes on saying so for some time. `arrived`: Supabase has it, and its notices are still
-- to be given.
alter table sealed_writes add column link text;
alter table sealed_writes add column told integer not null default 0 check(told in(0,1));
alter table sealed_writes add column arrived integer not null default 0 check(arrived in(0,1));
create unique index sealed_writes_link on sealed_writes(link) where link is not null;
insert into contact_state(k,v) values('first:reservations','0');
