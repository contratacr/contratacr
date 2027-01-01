-- The Instagram connection and what was brought from it (src/lib/datos/instagram, docs/infra/puerta-de-datos.md). The token, the name and number of the account and each link are only a ref of the encrypted base.
create table datos_instagram_connections(user_id text primary key,provider text not null check(provider in('meta','sandbox')),ig_user_id text not null,username text,access_token text not null,token_expires_at text,created_at text not null,updated_at text not null) without rowid;
create table datos_instagram_media_imports(id text primary key,user_id text not null,target_kind text not null check(target_kind in('place','portfolio')),target_id text not null,media_id text not null,permalink text,result_ref text not null,created_at text not null) without rowid;
create unique index instagram_media_imports_user_id_target_kind_target_id_media_key on datos_instagram_media_imports(user_id,target_kind,target_id,media_id);
insert into datos_areas(area) values('instagram');
