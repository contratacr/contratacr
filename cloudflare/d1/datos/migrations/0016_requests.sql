-- The copy of requests and proposals (docs/infra/solicitudes-d1.md): area `solicitudes`. PRIVATE: what a client asked for and what each
-- professional answered. Same columns as src/lib/data-d1/tables.ts. No phone, no e-mail, no budget; of a photo, only its address.
create table projects(_k text primary key,_h text not null,_at integer not null,_seen integer not null,
 id text not null,client_id text,category_id text,title text,description text,provincia_id text,canton_id text,photo_urls text,status text,created_at text,updated_at text,work_done_at text,completed_at text,accepted_professional_id text,archived_by_client integer,allow_direct_contact integer,contact_mode text,guided_answers text,target_professional_id text,client_name_snapshot text) without rowid;
create index projects_client on projects(client_id,created_at);
create index projects_target on projects(target_professional_id,created_at);
create index projects_id on projects(id);
create table proposals(_k text primary key,_h text not null,_at integer not null,_seen integer not null,
 id text not null,project_id text,professional_id text,price integer,price_max integer,needs_visit integer,start_when text,message text,status text,created_at text,withdrawn_at text) without rowid;
create index proposals_project on proposals(project_id,created_at);
create index proposals_professional on proposals(professional_id,created_at);
insert into copy_state(area,k,v) select 'solicitudes',s.key,s.value
 from json_each('{"schema":"1","complete":"0","fresh_at":"0","lease":"0","hold":"0","walk_on":"0","walk_run":"0","walk_done_at":"0"}') s;
