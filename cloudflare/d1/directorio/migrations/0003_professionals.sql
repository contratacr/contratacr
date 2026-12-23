-- Copy of the public professional profiles (docs/infra/profesionales-d1.md). Written only by the sync of the Worker and by the
-- panel after a decision; every value comes from migration 793 and is already public. No e-mail, WhatsApp number, identity
-- number, notes or moderation. The tables of the directory (0001, 0002) are not touched.
create table pro(
 id text primary key,
 h text not null,at integer not null,seen integer not null,-- fingerprint, when it was read (microseconds of the source), last comparison
 ver text,cat text,prov text,cant text,vid integer not null,country integer not null,
 ra real,rc integer,verified integer,hr integer,created integer not null,
 bio text,bn text,-- lower case, only to search
 wh text,-- opening hours
 s text not null,-- what a result card needs
 d text not null) without rowid;-- the rest of the page
create index pro_best on pro(ra desc,rc desc,verified desc,created desc);
-- Services, trades, areas and insurers of each profile: k says which (read.ts).
create table pro_tag(k text not null,v text not null,id text not null,primary key(k,v,id)) without rowid;
create index pro_tag_id on pro_tag(id);
-- Every address that opens a profile: its own, the old ones and the short one.
create table pro_name(slug text primary key,id text not null) without rowid;
create index pro_name_id on pro_name(id);
-- Profiles that left, and when: an older answer cannot bring them back.
create table pro_gone(id text primary key,at integer not null) without rowid;
create table pro_state(k text primary key,v text not null) without rowid;
insert into pro_state(k,v) values('schema','1'),('complete','0'),('fresh_at','0'),('lease','0'),('hold','0'),('walk_on','0'),('walk_run','0'),('walk_done_at','0');
