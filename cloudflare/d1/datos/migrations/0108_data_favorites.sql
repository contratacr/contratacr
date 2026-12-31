-- What each person saves, whole (src/lib/datos/favoritos, docs/infra/puerta-de-datos.md). `snapshot` is only a ref of the encrypted base.
create table datos_saved_items(id text primary key,user_id text not null,item_type text not null check(item_type in('offer','job','project')),item_id text not null,snapshot text not null,created_at text not null) without rowid;
create unique index saved_items_user_id_item_type_item_id_key on datos_saved_items(user_id,item_type,item_id);
create index datos_saved_items_user on datos_saved_items(user_id,created_at);
create index datos_saved_items_item on datos_saved_items(item_type,item_id);
create table datos_saved_professionals(id text primary key,client_id text not null,professional_id text not null,created_at text not null,snapshot text) without rowid;
create unique index saved_professionals_client_id_professional_id_key on datos_saved_professionals(client_id,professional_id);
create index datos_saved_professionals_client on datos_saved_professionals(client_id,created_at);
create index datos_saved_professionals_professional on datos_saved_professionals(professional_id);
insert into datos_areas(area) values('favoritos');
