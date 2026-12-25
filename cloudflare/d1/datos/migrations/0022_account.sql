-- The figures, the quotes and the support cases of each account (docs/infra/cuenta-d1.md): areas `estadisticas`, `cotizaciones` and `soporte`, same
-- rules as 0001. PRIVATE: whose they are is decided by whoever reads. No identity number, no code of a public link, no file and no name of one.
create table own_offer_rows(_k text primary key,_h text not null,_at integer not null,_seen integer not null,
 id text not null,professional_id text,title text,created_at text) without rowid;
create index own_offer_rows_professional on own_offer_rows(professional_id,created_at);
create table quote_rows(_k text primary key,_h text not null,_at integer not null,_seen integer not null,
 id text not null,professional_id text,client_id text,client_name text,client_phone text,client_email text,quote_number integer,project_id text,proposal_id text,title text,items text,tax_mode text,subtotal integer,tax_amount integer,total integer,
 notes text,valid_until text,status text,accepted_at text,declined_at text,created_at text,updated_at text,has_client_id integer) without rowid;
create index quote_rows_professional on quote_rows(professional_id,created_at);
create index quote_rows_client on quote_rows(client_id,created_at);
create table support_case_rows(_k text primary key,_h text not null,_at integer not null,_seen integer not null,
 id text not null,user_id text not null,subject text,topic text,message text,status text,case_number integer,user_confirmed integer,created_at text,last_reply_at text,last_reply_role text,identity_review integer not null) without rowid;
create index support_case_rows_user on support_case_rows(user_id);
create index support_case_rows_id on support_case_rows(id);
create table support_message_rows(_k text primary key,_h text not null,_at integer not null,_seen integer not null,
 id text not null,ticket_id text not null,sender_role text,sender_name text,body text,created_at text,has_files integer not null) without rowid;
create index support_message_rows_ticket on support_message_rows(ticket_id,created_at);
-- The visits and taps of one publication (0013 only finds them by professional or by kind). An event without that reference is not in the index.
create index interaction_events_project_view on interaction_events(json_extract(metadata,'$.projectId'),created_at) where json_extract(metadata,'$.projectId') is not null;
create index interaction_events_project_contact on interaction_events(json_extract(metadata,'$.project_id'),created_at) where json_extract(metadata,'$.project_id') is not null;
create index interaction_events_job on interaction_events(json_extract(metadata,'$.jobId'),created_at) where json_extract(metadata,'$.jobId') is not null;
create index interaction_events_offer on interaction_events(json_extract(metadata,'$.offerId'),created_at) where json_extract(metadata,'$.offerId') is not null;
insert into copy_state(area,k,v) select a.value,s.key,s.value
 from json_each('["estadisticas","cotizaciones","soporte"]') a,json_each('{"schema":"1","complete":"0","fresh_at":"0","lease":"0","hold":"0","walk_on":"0","walk_run":"0","walk_done_at":"0"}') s;
