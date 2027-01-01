-- What ContrataCR costs (src/lib/datos/costos, docs/infra/puerta-de-datos.md).
create table datos_admin_cost_services(service_id text primary key,monthly_usd real,annual_usd real,since text,usage_note text,usage_updated_at text,notes text,updated_at text not null) without rowid;
create table datos_admin_cost_entries(id text primary key,kind text not null check(kind in('recurrente','unico','publicidad','contenido')),service_id text,vendor text not null,description text not null,amount real not null check(amount>=0),currency text not null check(currency in('USD','CRC')),spent_on text not null,quantity integer check(quantity is null or quantity>0),notes text,created_by text,created_at text not null) without rowid;
create index datos_admin_cost_entries_spent_on on datos_admin_cost_entries(spent_on desc,id desc);
create index datos_admin_cost_entries_created_by on datos_admin_cost_entries(created_by);
insert into datos_areas(area) values('costos');
