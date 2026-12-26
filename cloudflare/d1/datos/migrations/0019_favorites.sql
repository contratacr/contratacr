-- What each person saved (docs/infra/favoritos-d1.md): area `favoritos`, same rules as 0001. PRIVATE: whose they are is decided by whoever reads.
create table saved_item_rows(_k text primary key,_h text not null,_at integer not null,_seen integer not null,
 id text not null,user_id text not null,item_type text not null,item_id text not null,created_at text,snapshot text,whole integer not null) without rowid;
create index saved_item_rows_user on saved_item_rows(user_id,created_at);
create table saved_professional_rows(_k text primary key,_h text not null,_at integer not null,_seen integer not null,
 id text not null,client_id text,professional_id text,created_at text,snapshot text,whole integer not null) without rowid;
create index saved_professional_rows_client on saved_professional_rows(client_id,created_at);
insert into copy_state(area,k,v) select 'favoritos',s.key,s.value from json_each('{"schema":"1","complete":"0","fresh_at":"0","lease":"0","hold":"0","walk_on":"0","walk_run":"0","walk_done_at":"0"}') s;
