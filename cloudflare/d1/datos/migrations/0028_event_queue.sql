-- Usage events that D1 receives first and Supabase receives in groups (docs/infra/eventos-en-grupo.md). PRIVATE: accounts; read only by
-- the server. It is not a copy: a row is what one request brought, it lives a minute or two and leaves once Supabase has it.
-- `n` orders by time and is never used again; no other index, so a request costs one written row to come in and one to leave.
create table event_queue(n text primary key,at integer not null,viewer text,kind text not null check(kind in('interaction','journey')),events text not null) without rowid;
-- `ready`: 1, events come in here; 0, they go to Supabase (the cron puts 1 with the variable on and the function of Supabase in place);
-- `off`, the same as 0 and only a person changes it. `source`: whose database it is. `lease`: someone is sending until then.
create table event_state(k text primary key,v text not null) without rowid;
insert into event_state(k,v) values('ready','0'),('source',''),('lease','0');
