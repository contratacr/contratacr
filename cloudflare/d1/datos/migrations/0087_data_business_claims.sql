-- The claims of a business and what happened to each one, part of `negocios` (src/lib/datos/negocios, docs/infra/puerta-de-datos.md). The address, the evidence, the note and the mark of a code are kept in the
-- encrypted base: here only their references. The area is not to be turned on until the rest of it is here.
create table datos_dir_place_claims(id text primary key,place_id text not null,claimant_id text not null,method text not null,status text not null default 'open',is_dispute integer not null default 0,self_signup integer not null default 0,
 contact_email text,evidence text not null,note text,otp_hash text,otp_expires_at text,otp_sends integer not null default 0,otp_attempts integer not null default 0,otp_last_sent_at text,decision_reason text,reviewed_by text,
 reviewed_at text,expires_at text not null,created_at text not null,updated_at text not null,resolved_at text) without rowid;
create unique index dir_place_claims_one_open on datos_dir_place_claims(place_id) where status in('open','code_sent');
create index datos_dir_place_claims_place on datos_dir_place_claims(place_id,claimant_id,created_at);
create index datos_dir_place_claims_claimant on datos_dir_place_claims(claimant_id,created_at);
create index datos_dir_place_claims_queue on datos_dir_place_claims(created_at) where status in('open','code_sent');
create index datos_dir_place_claims_due on datos_dir_place_claims(expires_at) where status in('open','code_sent');
create table datos_dir_place_claim_events(id integer primary key,claim_id text not null,actor_id text not null,event text not null,from_status text,to_status text not null,at text not null);
create index datos_dir_place_claim_events_claim on datos_dir_place_claim_events(claim_id,id);
-- Every manager of a person, also the revoked ones: which drafts are of an account that is being erased.
create index datos_dir_place_managers_person on datos_dir_place_managers(user_id);
