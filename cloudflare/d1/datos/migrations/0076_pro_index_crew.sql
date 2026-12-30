-- "Administrar mi negocio" in objects (docs/infra/negocio-en-objetos.md, section 9): one more thing that a person may have in several businesses, `crew` (key: the place that a
-- business gave them in only one job; person: theirs). A check cannot be changed in place: the same table again, with its rows. 0074 as it was may already be applied.
create table pro_index_next(kind text not null check(kind in('member','invite','request','quote','given','crew')),key text not null,owner text not null,person text,status text,place integer not null,
 live integer not null check(live in(0,1)),life integer not null,n integer not null,drop_at integer,primary key(kind,key,owner)) without rowid;
insert into pro_index_next(kind,key,owner,person,status,place,live,life,n,drop_at) select kind,key,owner,person,status,place,live,life,n,drop_at from pro_index;
drop table pro_index;
alter table pro_index_next rename to pro_index;
create index pro_index_person on pro_index(person,kind,place);
create index pro_index_owner on pro_index(owner);
create index pro_index_drop on pro_index(drop_at) where drop_at is not null;
