-- "Estoy aquí" (dir_place_checkins), whole, as part of `preguntas` (src/lib/datos/preguntas/llegadas.ts, docs/infra/puerta-de-datos.md).
create table datos_dir_place_checkins(id text primary key,place_id text not null,user_id text not null,day text not null,verified integer not null,created_at text not null) without rowid;
create unique index dir_place_checkins_place_id_user_id_day_key on datos_dir_place_checkins(place_id,user_id,day);
create index datos_dir_place_checkins_user on datos_dir_place_checkins(user_id,day);
