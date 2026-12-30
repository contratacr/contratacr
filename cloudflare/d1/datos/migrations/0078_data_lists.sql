-- The saved lists of businesses, whole (src/lib/datos/listas, docs/infra/puerta-de-datos.md). The link of a list is a code of a person: here only its ref in the encrypted base and its mark.
-- The partial copies dir_saved_lists and dir_saved_list_items (0003_saved.sql) stay as they are.
create table datos_dir_saved_lists(id text primary key,owner_id text not null,name text not null,status text not null check(status in('active','deleted')),share_token text,share_token_h text,
 revision integer not null check(revision>0),created_at text not null,updated_at text not null,shared integer not null) without rowid;
create index datos_dir_saved_lists_owner on datos_dir_saved_lists(owner_id,status,created_at);
create unique index dir_saved_lists_share_token_key on datos_dir_saved_lists(share_token_h) where share_token_h is not null;
create table datos_dir_saved_list_items(list_id text not null,place_id text not null,added_at text not null,removed_at text,primary key(list_id,place_id)) without rowid;
create table datos_dir_saved_list_changes(id integer primary key,list_id text not null,actor_id text not null,action_id text not null,action text not null,place_id text,at text not null);
create index datos_dir_saved_list_changes_actor on datos_dir_saved_list_changes(actor_id,at);
-- Only the receipts of these actions: the rest of dir_place_actions stays in Supabase. `result` says the link of the list: also a ref.
create table datos_dir_place_actions(actor_id text not null,action_id text not null,input text not null,result text not null,created_at text not null,primary key(actor_id,action_id)) without rowid;
insert into datos_areas(area) values('listas');
