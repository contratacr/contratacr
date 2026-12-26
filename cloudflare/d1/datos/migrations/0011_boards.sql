-- Jobs, promotions and requests that are on their boards now (docs/infra/tableros-d1.md): area `tableros`, same rules as 0001. Only what anyone sees.
-- Numbers, e-mail addresses, hidden salaries, drafts, applications, proposals and notes stay in the source.
create table board_jobs(_k text primary key,_h text not null,_at integer not null,_seen integer not null,
 id text not null,owner_id text not null,created_at text not null,ends_on text,page text not null) without rowid;
create index board_jobs_id on board_jobs(id);
create table board_offers(_k text primary key,_h text not null,_at integer not null,_seen integer not null,
 id text not null,owner_id text not null,created_at text not null,ends_on text,page text not null) without rowid;
create index board_offers_id on board_offers(id);
create table board_requests(_k text primary key,_h text not null,_at integer not null,_seen integer not null,
 id text not null,owner_id text not null,created_at text not null,page text not null) without rowid;
create index board_requests_id on board_requests(id);
create index board_requests_newest on board_requests(created_at,id);
insert into copy_state(area,k,v) select 'tableros',s.key,s.value from json_each('{"schema":"1","complete":"0","fresh_at":"0","lease":"0","hold":"0","walk_on":"0","walk_run":"0","walk_done_at":"0"}') s;
