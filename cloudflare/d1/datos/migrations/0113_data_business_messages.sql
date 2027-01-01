-- Conversations between a person and a business, whole (src/lib/datos/buzon, docs/infra/puerta-de-datos.md). The subject and the words are only refs of the encrypted base.
create table datos_dir_place_threads(id text primary key,place_id text not null,customer_id text not null,kind text not null,subject text,review_id text,request_group text,created_by text not null,created_at text not null,last_message_at text not null,customer_read_at text,business_read_at text) without rowid;
create unique index datos_dir_place_threads_pair on datos_dir_place_threads(place_id,customer_id) where kind='message';
create unique index datos_dir_place_threads_review on datos_dir_place_threads(place_id,review_id) where kind='review';
create index datos_dir_place_threads_customer on datos_dir_place_threads(customer_id,last_message_at desc);
create index datos_dir_place_threads_place on datos_dir_place_threads(place_id,last_message_at desc);
create table datos_dir_place_thread_messages(id text primary key,thread_id text not null,action_id text not null,sender text not null,author_id text not null,body text not null,created_at text not null) without rowid;
create unique index dir_place_thread_messages_action_id_thread_id_key on datos_dir_place_thread_messages(action_id,thread_id);
create index datos_dir_place_thread_messages_thread on datos_dir_place_thread_messages(thread_id,created_at);
create index datos_dir_place_thread_messages_author on datos_dir_place_thread_messages(author_id,created_at);
insert into datos_areas(area) values('buzon');
