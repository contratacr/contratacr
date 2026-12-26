-- Whom each person contacted (docs/infra/seguimientos-d1.md): area `seguimientos`, same rules as 0001. PRIVATE: whose they are is decided by whoever reads.
create table contact_followup_rows(_k text primary key,_h text not null,_at integer not null,_seen integer not null,
 id text not null,professional_id text not null,client_id text,visitor_hash text,professional_name text,service_name text,contact_method text not null,status text not null,contacted_at text not null,follow_up_at text not null) without rowid;
create index contact_followup_rows_client on contact_followup_rows(client_id,contacted_at) where client_id is not null;
create index contact_followup_rows_visitor on contact_followup_rows(visitor_hash,contacted_at) where client_id is null;
insert into copy_state(area,k,v) select 'seguimientos',s.key,s.value from json_each('{"schema":"1","complete":"0","fresh_at":"0","lease":"0","hold":"0","walk_on":"0","walk_run":"0","walk_done_at":"0"}') s;
