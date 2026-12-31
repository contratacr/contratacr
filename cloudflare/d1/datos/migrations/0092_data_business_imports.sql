-- The bulk loads of the directory (src/lib/datos/negocios, docs/infra/puerta-de-datos.md): a batch and its rows, between `stage` and `commit`. The phone and the e-mails are kept in the encrypted base.
create table datos_dir_import_batches(id text primary key,source_id text not null,file_name text not null,file_sha256 text not null,part integer not null default 1,status text not null default 'staged',row_count integer not null,
 created_by text not null,action_id text not null,created_at text not null,committed_by text,committed_at text) without rowid;
create unique index dir_import_batches_source_id_file_sha256_part_key on datos_dir_import_batches(source_id,file_sha256,part);
create table datos_dir_import_rows(batch_id text not null,row_no integer not null,source_ref text not null,vertical_id text,name text,name_normalized text,admin_area_1 text,admin_area_2 text,admin_area_3 text,locality text,address_line text,
 lat real,lng real,location_precision text not null default 'exact',phone text,attributes text,status text not null,reason text,duplicate_of_place text,duplicate_of_row integer,place_id text,decided_at text,primary key(batch_id,row_no)) without rowid;
create table datos_dir_import_extra_batches(id text primary key,source_id text not null,file_name text not null,file_sha256 text not null,part integer not null default 1,status text not null default 'staged',row_count integer not null,
 created_by text not null,action_id text not null,created_at text not null,committed_by text,committed_at text) without rowid;
create unique index dir_import_extra_batches_source_id_file_sha256_part_key on datos_dir_import_extra_batches(source_id,file_sha256,part);
create table datos_dir_import_extra_rows(batch_id text not null,row_no integer not null,source_ref text not null,hours_raw text,hours text,website_raw text,website text,place_id text,hours_status text not null,website_status text not null,
 email_raw text,email text,email_edited_at text,email_status text not null default 'none',decided_at text,primary key(batch_id,row_no)) without rowid;
