-- The code sent to the phone of a business of its owner, and the health permit of a pharmacy, part of `negocios` (src/lib/datos/negocios, docs/infra/puerta-de-datos.md). The mark of a code is kept in the encrypted base.
create table datos_dir_place_phone_checks(place_id text primary key,user_id text not null,otp_hash text,otp_expires_at text,otp_attempts integer not null default 0,sends integer not null default 0,window_started_at text not null,
 last_sent_at text,verified_at text,created_at text not null) without rowid;
create index datos_dir_place_phone_checks_person on datos_dir_place_phone_checks(user_id);
create table datos_dir_place_permits(id text primary key,place_id text not null,permit_number text not null,authority text not null,evidence text not null,verified_by text not null,action_id text not null,created_at text not null) without rowid;
create index datos_dir_place_permits_place on datos_dir_place_permits(place_id,created_at);
