-- "Administrar mi negocio" in objects (docs/infra/negocio-en-objetos.md, section 9): of which business is what a person has in several of them. PRIVATE. Each business writes its own
-- rows from its `outbox`; the site only reads them. It says where to ask, never whether somebody may: that is decided by the business, in each request.
-- Neither a text, nor a name, nor an e-mail, nor a phone, nor an amount: only ids, a state and hours.
-- `kind`: `member` (key: the person), `invite` (key: the mark of the code), `request`, `quote` and `given`, a file of a job (key: theirs; person: whoever asked for it or was given it).
-- `life`, `n`: which opening of that business and which of its messages. An older one, or the same one again, changes nothing. `live` 0: it was, and it stays a while so that an older
-- message does not bring it back; a `member` who left stays, so that the business is told the day that account is deleted. `drop_at`: when the row goes.
create table pro_index(kind text not null check(kind in('member','invite','request','quote','given')),key text not null,owner text not null,person text,status text,place integer not null,
 live integer not null check(live in(0,1)),life integer not null,n integer not null,drop_at integer,primary key(kind,key,owner)) without rowid;
create index pro_index_person on pro_index(person,kind,place);
create index pro_index_owner on pro_index(owner);
create index pro_index_drop on pro_index(drop_at) where drop_at is not null;
-- A business that was erased, up to which opening.
create table pro_index_closed(owner text primary key,life integer not null,drop_at integer not null) without rowid;
create index pro_index_closed_drop on pro_index_closed(drop_at);
-- What a business left for the site to do: a notice to a person (`key`: whom; `value`: of what and which, without its words) or a file that goes (`key`: its place). Once each:
-- what was done stays a while as done, so that the same message again does not repeat it. `next`: from when it may be done.
create table pro_tasks(owner text not null,life integer not null,n integer not null,topic text not null check(topic in('notice','file')),key text not null,value text not null,at integer not null,
 done integer not null default 0 check(done in(0,1)),tries integer not null default 0,next integer not null,primary key(owner,life,n)) without rowid;
create index pro_tasks_next on pro_tasks(next) where done=0;
create index pro_tasks_done on pro_tasks(at) where done=1;
