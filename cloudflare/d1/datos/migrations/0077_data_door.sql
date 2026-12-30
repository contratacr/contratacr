-- The door of the data (docs/infra/puerta-de-datos.md): the areas that are saved here, and what the engine needs to save them. All of them start in `base`: Supabase, as always.
-- The tables of an area are apart, each one in its own file, with the prefix `datos_`: the partial copies already have the names of Supabase.

-- `base` Supabase. `yendo` nobody writes, its rows are coming. `d1` here. `volviendo` nobody writes, the last changes are going back. `paso`: where that trip is (src/lib/datos/pase.ts).
-- `turno`: the pass that is doing it; another one waits. `viaje`: its number, that never goes down: Supabase refuses to open or close for an older one.
-- `restaurada`: Supabase had later numbers than this base: it was restored to an earlier moment, and what is here is older than what is there. Its rows have to come again before it can go back.
create table datos_areas(area text primary key,estado text not null default 'base' check(estado in('base','yendo','d1','volviendo')),desde integer not null default 0,paso text,aviso text,
 turno text,turno_hasta integer not null default 0,viaje integer not null default 0,restaurada integer not null default 0) without rowid;
-- The mark is written by hand: only the trip itself skips a step. From `yendo` straight to `volviendo` a half copied area would be read; from `d1` to `base`, what Supabase does not have yet would be lost.
create trigger datos_areas_orden before update of estado on datos_areas when old.estado||'>'||new.estado in('base>d1','base>volviendo','yendo>volviendo','d1>base','d1>yendo') begin select raise(abort,'not a step of this trip');end;

-- Rows that Supabase does not have yet as they are here. The row is read when it is sent. `v`: the number of the change, one for all the tables, that never goes down (`espejo` of datos_numeros).
-- `de`: the account that is being deleted, if this change is of that. `motivo`: why Supabase refuses it, when it is for what the row says.
create table datos_espejo(tabla text not null,clave text not null,v integer not null,at integer not null,intentos integer not null default 0,de text,motivo text,primary key(tabla,clave)) without rowid;
create index datos_espejo_orden on datos_espejo(intentos,at);
create index datos_espejo_de on datos_espejo(de) where de is not null;

-- Rows that Supabase would never take, put aside when their area came back, so that the others could: whole as they were here (`fila`; null: it had been deleted), with their encrypted refs. Somebody
-- looks at them and deletes them; deleting an account deletes its own.
create table datos_apartadas(tabla text not null,clave text not null,fila text,refs text not null default '[]',motivo text not null,at integer not null,primary key(tabla,clave)) without rowid;
create trigger datos_apartadas_sobras after delete on datos_apartadas begin insert or ignore into datos_sobras(ref,at) select value,unixepoch()*1000 from json_each(old.refs) where value is not null;end;

-- Refs of the encrypted base that no row uses any more.
create table datos_sobras(ref text primary key,at integer not null) without rowid;
create index datos_sobras_orden on datos_sobras(at);

-- Notices of something that was saved, in the same step; the site gives them (avisar) and takes them away. What they say is encrypted, in the other base.
create table datos_avisos(id text primary key,cuerpo text not null,at integer not null,intentos integer not null default 0) without rowid;
create index datos_avisos_orden on datos_avisos(intentos,at);

-- The number that a table gives by itself, as a sequence: it may jump, never repeat.
create table datos_numeros(tabla text primary key,n integer not null) without rowid;

-- Always empty: writing in it stops the whole step. That is how a step says that what it had read has changed.
create table datos_choque(x integer constraint lo_leido_cambio check(x is null));
