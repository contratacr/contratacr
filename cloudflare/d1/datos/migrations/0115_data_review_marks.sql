-- A review that moderation took down also has its mark (src/lib/datos/moderacion, docs/infra/moderacion-en-d1.md). SQLite cannot change a check: the table of 0103 is made again, with what it had.
create table datos_moderation_marks_nueva(kind text not null check(kind in('project','job','offer','professional','account','review')),id text not null,retenida integer not null,hasta text,accion text,que text,estado text,at text not null,
 primary key(kind,id),check((accion is null)=(que is null))) without rowid;
insert into datos_moderation_marks_nueva select kind,id,retenida,hasta,accion,que,estado,at from datos_moderation_marks;
drop table datos_moderation_marks;
alter table datos_moderation_marks_nueva rename to datos_moderation_marks;
create index datos_moderation_marks_halfway on datos_moderation_marks(at) where accion is not null;
