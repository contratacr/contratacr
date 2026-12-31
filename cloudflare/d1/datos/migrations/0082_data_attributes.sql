-- What people say of a business ("¿Sabe si este lugar…?"), whole (src/lib/datos/atributos, docs/infra/puerta-de-datos.md). The partial copy goes on as it is, fed by the mirror.
create table datos_dir_place_attribute_answers(place_id text not null,key text not null,user_id text not null,answer text not null,created_at text not null,updated_at text not null,primary key(place_id,key,user_id)) without rowid;
create index datos_dir_place_attribute_answers_user on datos_dir_place_attribute_answers(user_id,updated_at);
insert into datos_areas(area) values('atributos');
