-- The copy of the notices of each person (docs/infra/avisos-d1.md). PRIVATE: the text of a notice may carry part of a message.
-- Same columns as the source (src/lib/data-d1/tables.ts). The push queue and the tokens of the phones are not here.
create table notifications(_k text primary key,_h text not null,_at integer not null,_seen integer not null,
 id text not null,user_id text,type text,title text,message text,data text,read integer,created_at text) without rowid;
create index notifications_user on notifications(user_id,created_at);
create index notifications_unread on notifications(user_id) where read=0;
insert into copy_state(area,k,v) select 'avisos',s.key,s.value
 from json_each('{"schema":"1","complete":"0","fresh_at":"0","lease":"0","hold":"0","walk_on":"0","walk_run":"0","walk_done_at":"0"}') s;
