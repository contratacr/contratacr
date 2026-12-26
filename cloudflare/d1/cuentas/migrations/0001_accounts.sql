-- Accounts (docs/infra/cuentas-d1.md). A database of its own, `contratacr-cuentas(-test)`: nothing else reads it and no deploy applies it.
-- `leads`: '0' while Supabase is the one that knows (the import may write), '1' from the night of the change (the import can no longer).
create table account_state(k text primary key, v text not null) without rowid;
insert into account_state values('leads','0'),('complete','0');

create table people(
 id text primary key, email text, confirmed_at text, password text, banned_until text,
 app_meta text not null, user_meta text not null, last_sign_in_at text, created_at text not null, updated_at text) without rowid;
create unique index people_email on people(email) where email is not null;

create table identities(
 id text primary key, user_id text not null references people(id) on delete cascade, provider text not null, provider_id text not null,
 email text, data text not null, created_at text, last_sign_in_at text) without rowid;
create unique index identities_who on identities(provider,provider_id);
create index identities_person on identities(user_id);

-- `secret` is encrypted with a key that only the Worker has. `last_step`: a code serves once.
create table factors(
 id text primary key, user_id text not null references people(id) on delete cascade, name text, status text not null, secret text not null,
 created_at text not null, last_step integer not null default 0, last_by text) without rowid;
create index factors_person on factors(user_id);

-- Never the key itself, only its HMAC (`k`). A session that comes from Supabase has no `k` until its browser comes back.
create table sessions(
 id text primary key, user_id text not null references people(id) on delete cascade, k text unique, aal text not null, amr text not null, factor_id text,
 created_at text not null, not_after text, ended_at text) without rowid;
create index sessions_person on sessions(user_id);
-- The renewal keys that Supabase would still accept, as HMAC.
create table old_keys(k text primary key, session_id text not null references sessions(id) on delete cascade) without rowid;
create index old_keys_session on old_keys(session_id);
