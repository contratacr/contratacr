-- The public answers of a business to its reviews in an area of their own, that D1 may be the first to save (docs/infra/lo-del-dueno-primero-d1.md, section 7). Needs 0002, 0024, 0027 and 0051.
-- It only adds, AFTER 913 of Supabase and after the code that knows it: with this, the area `respuestas` begins to be copied. Off until `replies` is 1. Back to 0 at any time: what waits is
-- sent all the same. Never who wrote the answer.
create table dir_place_replies(_k text primary key,_h text not null,_at integer not null,_seen integer not null,
 review_id text not null,place_id text not null,reply text not null,reply_at text,reply_status text,revision integer not null,edited_at text) without rowid;
create unique index dir_place_replies_own on dir_place_replies(review_id);
insert into copy_state(area,k,v) select 'respuestas',s.key,s.value from json_each('{"schema":"1","complete":"0","fresh_at":"0","lease":"0","hold":"0","walk_on":"0","walk_run":"0","walk_done_at":"0","leads":"0","replies":"0"}') s;
-- A first answer whose review has an account: whoever wrote it is told once Supabase has the answer. It lives until then.
create table reply_tells(review_id text primary key,at integer not null,next integer not null,tries integer not null default 0) without rowid;
create index reply_tells_next on reply_tells(next);
