-- Screens seen that D1 receives first and Supabase receives in groups (docs/infra/eventos-en-grupo.md, section 8). PRIVATE: accounts; read only by the
-- server. With 852 of Supabase. Apart from event_queue: a Worker of before would not know how to send them, and would leave the rest waiting too.
create table screen_queue(n text primary key,at integer not null,viewer text,events text not null) without rowid;
-- `screens`: 1, they come in here; 0, they go to Supabase (the cron puts 1 with the variable on, the events coming in and 852 in place);
-- `off`, the same as 0 and only a person changes it.
insert into event_state(k,v) values('screens','0');
