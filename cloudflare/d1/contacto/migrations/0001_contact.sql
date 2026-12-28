-- The contact details of people, in a database of their own (docs/infra/datos-de-contacto.md). PRIVATE: only src/lib/contact opens it, in the main Worker.
-- `sealed` is the phone and the e-mail, encrypted with a key that is not here. The rest says whose they are, never what they say.
create table contacts(
 kind text not null check(kind in('request')),
 item text not null,
 owner text not null,
 key_name text not null,
 sealed text not null,
 at integer not null,
 primary key(kind,item)
) without rowid;
create index contacts_owner on contacts(owner);
-- Who asked for one, and whether it was given. Not what it said.
create table contact_reads(
 id integer primary key,
 at integer not null,
 reader text not null,
 kind text not null,
 item text not null,
 owner text not null,
 given integer not null check(given in(0,1)),
 why text not null
);
create index contact_reads_owner on contact_reads(owner,at);
create index contact_reads_reader on contact_reads(reader,at);
create index contact_reads_at on contact_reads(at);
-- Accounts that left: a save that arrives late does not bring them back.
create table contact_gone(owner text primary key,at integer not null) without rowid;
-- `mode`: `off` (Supabase answers, as today), `compare` (it is copied and compared, and Supabase answers) or `on`. Only a person changes it, and it counts at once.
-- The rest is written by the job of every minute (copy.ts): `lease`, who is writing; `fresh`, until when nothing was missing; `trust`, whether the last whole comparison found nothing different;
-- `pass`, the comparison that is going on, and `done`, the last one: how many, never whose.
create table contact_state(k text primary key,v text not null) without rowid;
insert into contact_state(k,v) values('schema','1'),('mode','off'),('lease',''),('fresh','0'),('trust','0'),('pass',''),('done',''),('tidied','0');
