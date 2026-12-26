-- Who is on the other side of a conversation (docs/infra/lista-mensajes-d1.md): area `personas`, same rules as 0001. PRIVATE: whose conversations are shown is
-- decided by whoever reads. With 853 of Supabase. `scope`: `off` or `all`; only a person changes it, and `off` goes back to Supabase at once, without a
-- deployment.
create table chat_people(_k text primary key,_h text not null,_at integer not null,_seen integer not null,
 id text not null,full_name text,avatar_url text,professional_id text,slug text,business_name text,public_business_name_only integer,whatsapp text,seen_on text,whole integer not null) without rowid;
create unique index chat_people_id on chat_people(id);
insert into copy_state(area,k,v) select 'personas',s.key,s.value from json_each('{"schema":"1","complete":"0","fresh_at":"0","lease":"0","hold":"0","walk_on":"0","walk_run":"0","walk_done_at":"0","scope":"off"}') s;
