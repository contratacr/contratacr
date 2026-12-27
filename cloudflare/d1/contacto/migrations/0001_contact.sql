-- The contact details of people, in a database of their own (docs/infra/datos-de-contacto.md). A trial: not created anywhere, and no route uses it. PRIVATE: only src/lib/contact/door.ts opens it.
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
-- `mode`: `off` (Supabase answers, as today) or `on`. Only a person changes it, and it counts at once.
create table contact_state(k text primary key,v text not null) without rowid;
insert into contact_state(k,v) values('schema','1'),('mode','off');
