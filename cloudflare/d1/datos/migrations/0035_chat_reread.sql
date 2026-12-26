-- Reading an open conversation again without what is not needed (docs/infra/mensajes-relectura.md). No data of anybody: one switch, read only by the server.
-- `scope`: `off` or `all`; only a person changes it, and `off` goes back at once, without a deployment. It also needs CHAT_LEAN_REREAD=1 in the Worker.
create table chat_reread_state(k text primary key,v text not null check(v in('off','all'))) without rowid;
insert into chat_reread_state(k,v) values('scope','off');
