-- A vote or a reaction that was said to be saved and that Supabase refused when it arrived (docs/infra/escrituras-d1.md, section 12): whoever marked it hears it once. PRIVATE, and
-- no page reads it. One note for each person and review, or list of businesses (`list`: `review_id` is the list); it lives until the next minute. `k`: the key of what was refused. It only adds: before or after the code that knows it.
create table refused_votes(owner text not null,kind text not null check(kind in('place','pro','list')),review_id text not null,k text not null,at integer not null,next integer not null,tries integer not null default 0,primary key(owner,kind,review_id)) without rowid;
create index refused_votes_next on refused_votes(next);
