-- D1 may be the first to save a vote or a reaction on the review of a place, and a review with an account (docs/infra/votos-d1.md, section 6). Needs 0026 and 0027, and 905 in
-- Supabase before `scope` changes. It only adds: before or after the code that knows it. `scope`: `off` (these are written in Supabase, as always) or `all`; only a person
-- changes it, and `off` counts from the next one, without a deployment. The votes on the reviews of professionals do not look at it.
create index pro_review_states_own on pro_review_states(client_id,professional_id) where client_id is not null;
-- What still has to be told of a review once Supabase has it. PRIVATE, and no page reads it. `data` has no text: a fingerprint says whether it is still the same one. Usually it
-- lives a second; the job of every minute takes what a request could not finish. `target`: the place or the professional.
create table review_tells(kind text not null check(kind in('place','pro')),owner text not null,target text not null,id text not null,data text not null,at integer not null,next integer not null,tries integer not null default 0,primary key(owner,kind,target)) without rowid;
create index review_tells_next on review_tells(next);
insert into copy_state(area,k,v) values('votos','scope','off');
