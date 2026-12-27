-- Visits to the page of a business or a listing that D1 receives first and Supabase receives in groups (docs/infra/visitas-en-grupo.md). With 924 of Supabase. PRIVATE: read
-- only by the server. It is not a copy: a row waits ten minutes at most and leaves once Supabase has answered. `visitor` is the HMAC of the device that the counters already use;
-- `actor`, only with a session, so that Supabase can leave out the business's own. `k` says all of it: the same visit twice is one row, with one written row to come in and one to leave.
create table visit_queue(k text primary key,at integer not null,kind text not null check(kind in('lugar','anuncio')),item text not null,metric text not null,visitor text not null,actor text,day text not null,
 known integer /* only to compare: whether Supabase, which counted it as always, found what was visited */) without rowid;
-- `mode`: `off`, `compare` (Supabase counts as always and D1 only checks) or `on`. `profiles`: `on`, the visit to a professional does not ask first whose the profile is. Only a person changes
-- these two, and `off` goes back at once, without a deployment. `ready`: the cron says that 924 is there. `source`: whose database it is. `lease`: someone is sending until then.
create table visit_state(k text primary key,v text not null) without rowid;
insert into visit_state(k,v) values('mode','off'),('profiles','off'),('ready','0'),('source',''),('lease','0'),('same','0'),('other','0'),('gone','0');
