-- Who may not publish now and what moderation took down, for the areas that are saved here (src/lib/datos/moderacion, docs/infra/moderacion-en-d1.md). Without reasons nor who decided: that is only in Supabase (993).
-- `accion` and `que`: a decision that has begun and has not ended. `estado`: how the publication was, to give it back.
create table datos_moderation_marks(kind text not null check(kind in('project','job','offer','professional','account')),id text not null,retenida integer not null,hasta text,accion text,que text,estado text,at text not null,
 primary key(kind,id),check((accion is null)=(que is null))) without rowid;
create index datos_moderation_marks_halfway on datos_moderation_marks(at) where accion is not null;
insert into datos_areas(area) values('moderacion');
