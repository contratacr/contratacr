-- What the areas saved in D1 have of contact details, names and links with a code (docs/infra/puerta-de-datos.md). It is saved here first, and then the row that names its `ref` in the other base.
-- `vigente` 0: not known yet whether that row was saved; a minute later the engine looks, and what no row uses is deleted. `fila`: the key of its row.
create table datos_sellados(ref text primary key,tabla text not null,columna text not null,fila text not null,key text not null,sealed text not null,vigente integer not null default 0,at integer not null) without rowid;
create index datos_sellados_sueltos on datos_sellados(at) where vigente=0;
