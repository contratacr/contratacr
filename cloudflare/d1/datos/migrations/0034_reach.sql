-- Which professionals have the app (docs/infra/alcance-d1.md): area `alcance`, same rules as 0001. PRIVATE: only a yes or no leaves the server. With 850
-- of Supabase. `scope`: `off` or `all`; only a person changes it, and `off` goes back to Supabase at once, without a deployment.
create table app_reach(_k text primary key,_h text not null,_at integer not null,_seen integer not null,
 id text not null,seen_on text) without rowid;
create unique index app_reach_id on app_reach(id);
insert into copy_state(area,k,v) select 'alcance',s.key,s.value from json_each('{"schema":"1","complete":"0","fresh_at":"0","lease":"0","hold":"0","walk_on":"0","walk_run":"0","walk_done_at":"0","scope":"off"}') s;
