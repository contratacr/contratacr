-- What the bar of every page shows of its own account (docs/infra/barra-d1.md): area `barra`, same rules as 0001. PRIVATE: whose it is is decided by
-- whoever reads. With 848 of Supabase. `scope`: `off` or `all`; only a person changes it, and `off` goes back to Supabase at once, without a deployment.
create table bar_accounts(_k text primary key,_h text not null,_at integer not null,_seen integer not null,
 id text not null,avatar_url text,professional_id text,business_name text,verification_status text,whole integer not null) without rowid;
create unique index bar_accounts_id on bar_accounts(id);
insert into copy_state(area,k,v) select 'barra',s.key,s.value from json_each('{"schema":"1","complete":"0","fresh_at":"0","lease":"0","hold":"0","walk_on":"0","walk_run":"0","walk_done_at":"0","scope":"off"}') s;
