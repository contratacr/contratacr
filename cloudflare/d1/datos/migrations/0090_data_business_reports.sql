-- The reports of a place, part of `negocios` (src/lib/datos/negocios, docs/infra/puerta-de-datos.md). The ones of a listing stay in Supabase. `message`, `contact_email` and `resolution_note` are what people wrote:
-- here only their refs in the encrypted base.
create table datos_dir_reports_negocios(id text primary key,place_id text not null,kind text not null check(kind in('wrong_info','closed','duplicate','removal_request','abuse','other')),message text not null,contact_email text,
 reporter_id text,input_hash text not null,status text not null check(status in('open','accepted','rejected')),resolution_note text,resolved_by text,resolved_at text,created_at text not null) without rowid;
create index datos_dir_reports_negocios_place on datos_dir_reports_negocios(place_id,created_at);
create index datos_dir_reports_negocios_reporter on datos_dir_reports_negocios(reporter_id) where reporter_id is not null;
create index datos_dir_reports_negocios_recent on datos_dir_reports_negocios(created_at) where contact_email is not null;
