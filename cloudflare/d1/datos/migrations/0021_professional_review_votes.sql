-- The votes on the reviews of professionals (docs/infra/votos-d1.md): area `votos`, same rules as 0001. PRIVATE: who voted is never answered.
create table pro_review_states(_k text primary key,_h text not null,_at integer not null,_seen integer not null,
 id text not null,professional_id text not null,client_id text,owner_id text,published integer not null,held integer not null) without rowid;
create index pro_review_states_professional on pro_review_states(professional_id);
create index pro_review_states_id on pro_review_states(id);
create table pro_review_votes(_k text primary key,_h text not null,_at integer not null,_seen integer not null,
 review_id text not null,voter_id text not null) without rowid;
create index pro_review_votes_review on pro_review_votes(review_id,voter_id);
insert into copy_state(area,k,v) select 'votos',s.key,s.value from json_each('{"schema":"1","complete":"0","fresh_at":"0","lease":"0","hold":"0","walk_on":"0","walk_run":"0","walk_done_at":"0"}') s;
