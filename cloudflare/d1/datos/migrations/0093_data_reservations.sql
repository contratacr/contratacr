-- Table reservations and the waitlist, whole (src/lib/datos/reservas, docs/infra/puerta-de-datos.md). Name, phone, e-mail, note, private link and receipts are only refs of the encrypted base.
create table datos_dir_reservation_settings(place_id text primary key,enabled integer not null,waitlist_enabled integer not null,party_max integer not null,horizon_days integer not null,min_notice_minutes integer not null,slots text not null,revision integer not null,updated_by text not null,member_id text,updated_at text not null) without rowid;
create table datos_dir_reservation_settings_history(id integer primary key,place_id text not null,revision integer not null,snapshot text not null,actor_id text not null,member_id text,action_id text not null,at text not null);
create unique index dir_reservation_settings_history_place_id_revision_key on datos_dir_reservation_settings_history(place_id,revision);
create table datos_dir_reservations(id text primary key,place_id text not null,kind text not null,reference text not null,day text not null,slot_time text,party_size integer not null,name text not null,phone text,email text,note text,customer_id text,visitor_hash text,status text not null,revision integer not null,created_at text not null,updated_at text not null,access_hash text,access_hash_h text) without rowid;
create unique index dir_reservations_reference_key on datos_dir_reservations(reference);
create unique index dir_reservations_access_hash_key on datos_dir_reservations(access_hash_h);
create index datos_dir_reservations_place_day on datos_dir_reservations(place_id,day,slot_time);
create index datos_dir_reservations_place_new on datos_dir_reservations(place_id,created_at);
create index datos_dir_reservations_customer on datos_dir_reservations(customer_id,day,created_at);
create index datos_dir_reservations_visitor on datos_dir_reservations(visitor_hash,created_at);
create table datos_dir_reservation_events(id integer primary key,reservation_id text not null,actor_id text,member_id text,action_id text not null,action text not null,from_status text,to_status text not null,at text not null);
create index datos_dir_reservation_events_res on datos_dir_reservation_events(reservation_id,id);
create table datos_dir_reservation_notices(id integer primary key,reservation_id text not null,kind text not null,channel text not null,sender text not null,action_id text not null,at text not null);
create unique index dir_reservation_notices_reservation_id_action_id_key on datos_dir_reservation_notices(reservation_id,action_id);
create table datos_dir_place_actions_reservas(actor_id text not null,action_id text not null,input text not null,result text not null,created_at text not null,primary key(actor_id,action_id)) without rowid;
insert into datos_areas(area) values('reservas');
