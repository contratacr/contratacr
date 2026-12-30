-- Reversa de 0076: la misma tabla sin las filas `crew`. Solo con PRO_NEGOCIO_DO apagado.
delete from pro_index where kind='crew';
create table pro_index_before(kind text not null check(kind in('member','invite','request','quote','given')),key text not null,owner text not null,person text,status text,place integer not null,
 live integer not null check(live in(0,1)),life integer not null,n integer not null,drop_at integer,primary key(kind,key,owner)) without rowid;
insert into pro_index_before(kind,key,owner,person,status,place,live,life,n,drop_at) select kind,key,owner,person,status,place,live,life,n,drop_at from pro_index;
drop table pro_index;
alter table pro_index_before rename to pro_index;
create index pro_index_person on pro_index(person,kind,place);
create index pro_index_owner on pro_index(owner);
create index pro_index_drop on pro_index(drop_at) where drop_at is not null;
