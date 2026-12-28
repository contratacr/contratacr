-- The accounts working from D1 (docs/infra/cuentas-d1.md, section 12). Nothing here is used while `leads` is '0'.
-- `in_supabase`: 0 until Supabase has the account; one that has it and is no longer there was deleted there.
alter table people add column in_supabase integer not null default 1;
-- While nobody has confirmed the e-mail: the HMAC of the browser that wrote the password. If another one confirms, the password goes.
alter table people add column made_by text;
-- 1: made here, while D1 leads. One that came from Supabase never begins again.
alter table people add column born_here integer not null default 0;
-- 1: made here and confirmed by somebody who did not start it. Before anybody enters, Supabase says if it begins again without what was written, or if it already has something and stays.
alter table people add column fresh integer not null default 0;
-- A renewal key is calculated from `seed`, `n` and a key that only the Worker has: it is written nowhere. `n` 0: still the one that Supabase gave.
alter table sessions add column seed text;
alter table sessions add column n integer not null default 0;
alter table sessions add column refreshed_at text;
alter table old_keys add column n integer not null default 0;

-- What travels by e-mail, only as HMAC. One of each kind for each person: a new one takes the place of the one before.
create table codes(
 user_id text not null references people(id) on delete cascade, kind text not null, email text not null, code_k text not null, link_k text not null unique,
 expires_at integer not null, tries integer not null default 0, primary key(user_id,kind)) without rowid;
-- A change of e-mail: both sides, one expiry, and which of them has answered.
create table mail_changes(
 user_id text primary key references people(id) on delete cascade, before text, next text not null, old_ok integer not null, new_ok integer not null default 0, expires_at integer not null) without rowid;
-- The browsers that have already signed in to an account, all the way: what strangers try against it does not count for them. Only the HMAC.
create table devices(k text not null, user_id text not null references people(id) on delete cascade, at integer not null, primary key(k,user_id)) without rowid;
create index devices_person on devices(user_id);
-- A trip to Google or Apple, by the HMAC of its state; and what it leaves for the browser that started it, which proves it with its PKCE key.
create table flows(k text primary key, provider text not null, redirect_to text not null, challenge text not null, nonce text not null, link_user text, link_session text, expires_at integer not null) without rowid;
create table grants(k text primary key, user_id text not null references people(id) on delete cascade, challenge text not null, link text, expires_at integer not null) without rowid;
-- Limits: the HMAC of who and what, never an e-mail or an address.
create table attempts(k text primary key, until integer not null, n integer not null) without rowid;

-- What Supabase still has to receive while going back is possible. `v` never goes back, so an old copy cannot cover a new one.
-- `tries`, `last_at`, `next_at`: one that fails waits longer each time and does not stop the rest.
create table person_changes(user_id text primary key, v integer not null, done integer not null default 0, tries integer not null default 0, last_at integer not null default 0, next_at integer not null default 0) without rowid;
create index person_changes_waiting on person_changes(next_at) where done<v;

create trigger people_new after insert on people when (select v from account_state where k='leads')='1' begin
 insert into person_changes(user_id,v) values(new.id,1) on conflict(user_id) do update set v=v+1; end;
create trigger people_changed after update of email,confirmed_at,password,banned_until,app_meta,user_meta,last_sign_in_at on people when (select v from account_state where k='leads')='1' begin
 insert into person_changes(user_id,v) values(new.id,1) on conflict(user_id) do update set v=v+1; end;
create trigger people_gone after delete on people when (select v from account_state where k='leads')='1' begin
 insert into person_changes(user_id,v) values(old.id,1) on conflict(user_id) do update set v=v+1; end;
create trigger identities_new after insert on identities when (select v from account_state where k='leads')='1' begin
 insert into person_changes(user_id,v) values(new.user_id,1) on conflict(user_id) do update set v=v+1; end;
create trigger identities_changed after update on identities when (select v from account_state where k='leads')='1' begin
 insert into person_changes(user_id,v) values(new.user_id,1) on conflict(user_id) do update set v=v+1; end;
create trigger identities_gone after delete on identities when (select v from account_state where k='leads')='1' begin
 insert into person_changes(user_id,v) values(old.user_id,1) on conflict(user_id) do update set v=v+1; end;
create trigger factors_changed after update of status on factors when (select v from account_state where k='leads')='1' begin
 insert into person_changes(user_id,v) values(new.user_id,1) on conflict(user_id) do update set v=v+1; end;
create trigger factors_gone after delete on factors when old.status='verified' and (select v from account_state where k='leads')='1' begin
 insert into person_changes(user_id,v) values(old.user_id,1) on conflict(user_id) do update set v=v+1; end;
create trigger sessions_new after insert on sessions when (select v from account_state where k='leads')='1' begin
 insert into person_changes(user_id,v) values(new.user_id,1) on conflict(user_id) do update set v=v+1; end;
create trigger sessions_changed after update of aal,ended_at,n on sessions when (select v from account_state where k='leads')='1' begin
 insert into person_changes(user_id,v) values(new.user_id,1) on conflict(user_id) do update set v=v+1; end;
create trigger sessions_gone after delete on sessions when old.ended_at is null and (select v from account_state where k='leads')='1' begin
 insert into person_changes(user_id,v) values(old.user_id,1) on conflict(user_id) do update set v=v+1; end;
