-- The documents people upload for a claim, part of `negocios` (src/lib/datos/negocios, docs/infra/puerta-de-datos.md). The files stay where they are: here only who uploaded which.
create table datos_dir_claim_uploads(path text primary key,claim_id text not null,uploader_id text not null,kind text not null,mime text not null,size integer not null,sha256 text not null,created_at text not null) without rowid;
create index datos_dir_claim_uploads_claim on datos_dir_claim_uploads(claim_id);
create index datos_dir_claim_uploads_uploader on datos_dir_claim_uploads(uploader_id,created_at);
