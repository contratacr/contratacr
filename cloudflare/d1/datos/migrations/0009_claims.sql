-- Claims and who manages a brand (docs/infra/reclamos-d1.md): area `reclamos`, same rules as 0001. PRIVATE. Which business, who and how, only while
-- the claim waits. Documents, evidence, notes, e-mails, codes and their fingerprints, and who decided and why, stay in the source.
create table dir_claim_states(_k text primary key,_h text not null,_at integer not null,_seen integer not null,
 id text not null,created_at text not null,place_id text,claimant_id text,method text,status text) without rowid;
create index dir_claim_states_claimant on dir_claim_states(claimant_id) where claimant_id is not null;
create index dir_claim_states_status on dir_claim_states(status,created_at);
create index dir_claim_states_created on dir_claim_states(created_at);
create table dir_brand_claims_waiting(_k text primary key,_h text not null,_at integer not null,_seen integer not null,
 id text not null,created_at text not null) without rowid;
create table dir_brand_managers(_k text primary key,_h text not null,_at integer not null,_seen integer not null,
 id text not null,brand_id text not null,user_id text not null,status text) without rowid;
create index dir_brand_managers_user on dir_brand_managers(user_id,status);
create table dir_claimed_brands(_k text primary key,_h text not null,_at integer not null,_seen integer not null,
 id text not null,wikidata text,revision integer not null) without rowid;
insert into copy_state(area,k,v) select 'reclamos',s.key,s.value from json_each('{"schema":"1","complete":"0","fresh_at":"0","lease":"0","hold":"0","walk_on":"0","walk_run":"0","walk_done_at":"0"}') s;
