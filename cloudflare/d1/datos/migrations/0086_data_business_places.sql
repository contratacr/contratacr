-- The businesses themselves (src/lib/datos/negocios, docs/infra/puerta-de-datos.md): the place, its hours, its history and who manages it. The partial copies of `dir_places` and `dir_place_managers` go on as they
-- are while the area is in Supabase. The area is not to be turned on until the rest of it is here.
create table datos_dir_places(id text primary key,slug text not null,vertical_id text not null,name text not null,name_normalized text,country_code text not null default 'CR',currency text not null default 'CRC',
 admin_area_1 text,admin_area_2 text,admin_area_3 text,locality text,address_line text,lat real,lng real,location_precision text not null default 'unknown',phone text,website text,email text,
 attributes text not null default '{}',status text not null default 'draft',verification_level text not null default 'unverified',rating_avg real,rating_count integer not null default 0,revision integer not null default 1,
 created_at text not null default(strftime('%Y-%m-%dT%H:%M:%S+00:00','now')),updated_at text not null default(strftime('%Y-%m-%dT%H:%M:%S+00:00','now')),claim_status text not null default 'unclaimed',search_haystack text) without rowid;
create unique index dir_places_slug_key on datos_dir_places(slug);
create index datos_dir_places_vertical on datos_dir_places(vertical_id,status);
create index datos_dir_places_name on datos_dir_places(name_normalized);
create table datos_dir_place_hours(place_id text not null,weekday integer not null,seq integer not null,opens text not null,closes text not null,primary key(place_id,weekday,seq)) without rowid;
create table datos_dir_place_history(id integer primary key,place_id text not null,action_id text not null,actor_id text not null,action text not null,revision integer not null,before text,after text not null,at text not null);
create index datos_dir_place_history_place on datos_dir_place_history(place_id,id);
create table datos_dir_place_managers(id text primary key,place_id text not null,user_id text not null,role text not null check(role in('owner','manager')),status text not null default 'active' check(status in('active','revoked')),
 claim_id text,granted_by text not null,granted_at text not null default(strftime('%Y-%m-%dT%H:%M:%S+00:00','now')),revoked_by text,revoked_at text,revoke_reason text) without rowid;
create unique index dir_place_managers_one_owner on datos_dir_place_managers(place_id) where role='owner' and status='active';
create unique index dir_place_managers_active on datos_dir_place_managers(place_id,user_id) where status='active';
create index datos_dir_place_managers_place on datos_dir_place_managers(place_id);
create index datos_dir_place_managers_user on datos_dir_place_managers(user_id) where status='active';
