-- Directory trim on TEST (owner 2026-12-14, docs/infra/directory-lean.md). Run ONLY by scripts/ci/directory-trim.sh, which
-- refuses any database that is not the test project. Variables: apply (true|false), target (places to keep, ~300),
-- counts (TSV of the verified exports: table, rows), pinned (slugs named in the repo's e2e tests and demo scripts).
-- One transaction. The dry run executes the SAME deletes and then ROLLBACKs, so its counts are the real ones.
--  1. Protected places (never deleted): any row in a table that references dir_places and is not derived import data,
--     owner/user rows in derived tables (owner media, owner provenance, history by a real user), claimed or owner-created
--     places, soft references (uuid/slug found in any other public table column) and slugs pinned by the repo.
--  2. Sample: stratified by case (menu, logo / no logo, photos / no photos, closed, hours, web, phone), vertical and
--     province, then topped up to :target.
--  3. Bookkeeping: dir_import_rows / dir_import_extra_rows TRUNCATE; dir_place_actions keeps owner, user and staff receipts
--     (import receipts = system actor or an osm/official/partner/web source, whoever ran it);
--     provenance and history of the removed places go with them (kept places keep theirs: the app reads them).
-- VACUUM FULL runs afterwards, outside the transaction (directory-trim.sh).
\set ON_ERROR_STOP 1
\pset pager off
\pset footer off
\timing off
select set_config('trim.target', :'target', false);
select set_config('trim.apply', :'apply', false);

begin;
set local statement_timeout=0;
set local lock_timeout='60s';

create temp table trim_pinned(slug text) on commit drop;
\set copy_pinned '\\copy trim_pinned from ' :'pinned'
:copy_pinned
create temp table trim_counts(tbl text, n bigint) on commit drop;
\set copy_counts '\\copy trim_counts from ' :'counts'
:copy_counts

-- Derived (import) children: a row matching the predicate may go with its place; any other row protects the place.
create temp table trim_derived(tbl text primary key, pred text not null) on commit drop;
insert into trim_derived values
 ('dir_place_hours','true'),
 ('dir_place_media','uploader_id is null and origin in(''seed'',''commons'',''openverse'',''collected'')'),
 ('dir_field_provenance','source_id not in(select id from public.dir_data_sources where kind in(''owner'',''user''))'),
 ('dir_place_history','actor_id not in(select id from auth.users)'),
 ('dir_import_rows','true'),
 ('dir_import_extra_rows','true'),
 ('dir_place_street_view','true'),
 ('dir_place_brands','true'),
 ('dir_brand_history','true');

-- Every FK into dir_places, from the catalog (any schema).
create temp table trim_fk on commit drop as
select c.conrelid::regclass::text as tbl, a.attname::text as col, c.confdeltype::text as on_delete,
       (select pred from trim_derived d where d.tbl=c.conrelid::regclass::text or 'public.'||d.tbl=c.conrelid::regclass::text) as pred
from pg_constraint c join pg_attribute a on a.attrelid=c.conrelid and a.attnum=c.conkey[1]
where c.contype='f' and c.confrelid='public.dir_places'::regclass and cardinality(c.conkey)=1;

create temp table trim_protect(id uuid, reason text) on commit drop;
create temp table trim_fk_stats(tbl text, col text, on_delete text, derived boolean, rows_total bigint, places_protected bigint) on commit drop;
do $$declare r record;tot bigint;prot bigint;begin
 for r in select * from trim_fk order by tbl,col loop
  execute format('select count(*) from %s where %I is not null',r.tbl,r.col) into tot;
  execute format('insert into trim_protect select distinct %1$I,%3$L from %2$s where %1$I is not null and not coalesce((%4$s),false)',
                 r.col,r.tbl,'fk:'||r.tbl||'.'||r.col,coalesce(r.pred,'false'));
  get diagnostics prot=row_count;
  insert into trim_fk_stats values(r.tbl,r.col,r.on_delete,r.pred is not null,tot,prot);
 end loop;
end $$;

insert into trim_protect select id,'claimed/verified' from public.dir_places
 where claim_status<>'unclaimed' or verification_level in('claimed','verified','license_verified');
insert into trim_protect select distinct coalesce((a.input->>'placeId'),(a.result->>'placeId'))::uuid,'owner action'
 from public.dir_place_actions a where (a.input#>>'{source,id}') in(select id from public.dir_data_sources where kind in('owner','user','staff'))
 and a.actor_id<>'c0a7f0e5-0000-4000-8000-000000000536'::uuid and coalesce((a.input->>'placeId'),(a.result->>'placeId')) ~ '^[0-9a-f-]{36}$';
insert into trim_protect select p.id,'pinned slug (repo)' from public.dir_places p join trim_pinned t on t.slug=p.slug;

-- Soft references: uuid columns named like place with no FK, and every json/text column of other public tables
-- scanned for place ids and slugs. Bookkeeping, derived and directory-internal tables are skipped.
create temp table trim_soft(tbl text, col text, places bigint) on commit drop;
do $$declare r record;n bigint;skip text[]:=array['dir_places','dir_place_actions','dir_field_provenance','dir_place_history',
  'dir_import_rows','dir_import_extra_rows','dir_place_hours','dir_place_media','dir_place_street_view','dir_place_brands',
  'dir_brand_history','dir_import_batches','dir_import_extra_batches','dir_place_search'];
begin
 for r in select c.relname::text tbl,a.attname::text col,format_type(a.atttypid,a.atttypmod) typ
   from pg_attribute a join pg_class c on c.oid=a.attrelid join pg_namespace s on s.oid=c.relnamespace
   where s.nspname='public' and c.relkind='r' and a.attnum>0 and not a.attisdropped and c.relname<>all(skip)
    and pg_total_relation_size(c.oid)<200*1024*1024
    and (format_type(a.atttypid,a.atttypmod) in('jsonb','json','text[]')
      or (format_type(a.atttypid,a.atttypmod)='uuid' and a.attname ~ 'place|lugar|business|negocio')
      or (format_type(a.atttypid,a.atttypmod) in('text','character varying') and a.attname ~ 'place|lugar|slug|url|link|path|href|target|negocio|business'))
    and not exists(select 1 from pg_constraint k where k.contype='f' and k.conrelid=c.oid and k.confrelid='public.dir_places'::regclass and a.attnum=any(k.conkey))
 loop
  if r.typ='uuid' then
   execute format('insert into trim_protect select distinct p.id,%L from public.%I t join public.dir_places p on p.id=t.%I','soft:'||r.tbl||'.'||r.col,r.tbl,r.col);
  else
   execute format($q$insert into trim_protect with x as(select distinct m[1] tok from public.%2$I t,
     regexp_matches(t.%3$I::text,'([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}|[a-z0-9]+(?:-[a-z0-9]+)*-[0-9a-f]{6,8})','g') m)
     select p.id,%1$L from x join public.dir_places p on p.slug=x.tok
     union select p.id,%1$L from x join public.dir_places p on p.id::text=x.tok$q$,'soft:'||r.tbl||'.'||r.col,r.tbl,r.col);
  end if;
  get diagnostics n=row_count;
  if n>0 then insert into trim_soft values(r.tbl,r.col,n);end if;
 end loop;
end $$;

create temp table trim_keep(id uuid primary key, why text) on commit drop;
insert into trim_keep select id,min(reason) from trim_protect where id is not null group by id;

-- Stratified sample among published / closed places that are not protected.
create temp table trim_feat on commit drop as
select p.id,p.vertical_id v,coalesce(p.admin_area_1,'?') prov,p.status,
 exists(select 1 from public.dir_place_media m where m.place_id=p.id and m.kind='logo' and m.status='active') logo,
 exists(select 1 from public.dir_place_media m where m.place_id=p.id and m.kind='photo' and m.status='active') photo,
 exists(select 1 from public.dir_place_media m where m.place_id=p.id and m.category='menu' and m.status='active') menu,
 exists(select 1 from public.dir_place_hours h where h.place_id=p.id) hours,
 p.phone is not null phone,p.website is not null web,md5(p.id::text) h
from public.dir_places p where p.status in('published','closed_permanently') and not exists(select 1 from trim_keep k where k.id=p.id);
do $$declare q record;begin
 for q in select * from (values('menu and photo and logo',10),('menu',25),('logo',25),('not logo',15),('photo',30),('not photo',15),
   ('status=''closed_permanently''',10),('hours',20),('web',10),('phone and not web',10),('not hours and not phone',5)) z(cond,n) loop
  execute format('insert into trim_keep select id,%L from trim_feat f where (f.status=''published'' or %L) and (%s) and not exists(select 1 from trim_keep k where k.id=f.id) order by h limit %s',
   'case: '||q.cond,q.cond like '%closed%',q.cond,q.n);
 end loop;
end $$;
insert into trim_keep select id,'vertical' from (select f.id,row_number() over(partition by v order by photo desc,logo desc,h) rn from trim_feat f
 where f.status='published' and not exists(select 1 from trim_keep k where k.id=f.id)) z where rn<=3;
insert into trim_keep select id,'province' from (select f.id,row_number() over(partition by prov order by photo desc,h) rn from trim_feat f
 where f.status='published' and not exists(select 1 from trim_keep k where k.id=f.id)) z where rn<=4;
insert into trim_keep select f.id,'top-up' from trim_feat f where f.status='published' and not exists(select 1 from trim_keep k where k.id=f.id)
 order by f.photo desc,f.h limit greatest(0,current_setting('trim.target')::int-(select count(*) from trim_keep));

\echo '== FKs into dir_places (derived = may be deleted with the place; places_protected = places kept by that table)'
select * from trim_fk_stats order by derived,places_protected desc,tbl;
\echo '== Soft references found (protect places)'
select * from trim_soft order by places desc;
\echo '== Kept places by reason'
select why,count(*) from trim_keep group by why order by count(*) desc;
\echo '== Kept sample coverage'
select count(*) kept,
 count(*) filter(where f.menu) menu,count(*) filter(where f.logo) logo,count(*) filter(where not f.logo) no_logo,
 count(*) filter(where f.photo) photo,count(*) filter(where not f.photo) no_photo,count(*) filter(where p.status='closed_permanently') closed,
 count(*) filter(where f.hours) hours,count(distinct p.vertical_id) verticals,count(distinct p.admin_area_1) provinces
from trim_keep k join public.dir_places p on p.id=k.id left join (select id,menu,logo,photo,hours from trim_feat) f on f.id=k.id;
\echo '== Plan'
select (select count(*) from public.dir_places) places_now,(select count(*) from trim_keep) keep,
       (select count(*) from public.dir_places p where not exists(select 1 from trim_keep k where k.id=p.id)) remove;
-- Hold writers off, then refuse if anything changed since the export.
lock table public.dir_places,public.dir_place_actions,public.dir_field_provenance,public.dir_place_history,
 public.dir_import_rows,public.dir_import_extra_rows,public.dir_place_hours,public.dir_place_media in exclusive mode;
do $$declare r record;n bigint;begin
 for r in select * from trim_counts loop
  execute format('select count(*) from public.%I',r.tbl) into n;
  raise notice 'export check %: exported % · now %',r.tbl,r.n,n;
  if n<>r.n then raise exception 'Table % changed since the export (% exported, % now): export again',r.tbl,r.n,n;end if;
 end loop;
 if (select count(*) from trim_counts)<5 then raise exception 'Exports missing: refusing to trim';end if;
end $$;

-- Immutability triggers (dir_immutable) on the tables we delete from: off inside this transaction only, by name.
create temp table trim_trg on commit drop as
select t.tgrelid::regclass::text tbl,t.tgname::text tg from pg_trigger t
where not t.tgisinternal and t.tgfoid='public.dir_immutable()'::regprocedure
 and t.tgrelid in(select tbl::regclass from trim_fk where pred is not null union select 'public.dir_places'::regclass union select 'public.dir_place_actions'::regclass);
do $$declare r record;begin for r in select * from trim_trg loop execute format('alter table %s disable trigger %I',r.tbl,r.tg);end loop;end $$;
\echo '== Other non-internal triggers on those tables (they stay on)'
select t.tgrelid::regclass tbl,t.tgname,t.tgfoid::regproc fn from pg_trigger t where not t.tgisinternal
 and t.tgrelid in(select tbl::regclass from trim_fk where pred is not null union select 'public.dir_places'::regclass union select 'public.dir_place_actions'::regclass)
 and t.tgfoid<>'public.dir_immutable()'::regprocedure;

create temp table trim_result(step text, rows bigint) on commit drop;
do $$declare n bigint;begin
 truncate public.dir_import_rows,public.dir_import_extra_rows;
 insert into trim_result values('truncate dir_import_rows + dir_import_extra_rows',null);
 -- Import receipts: the system actor, or any actor (the seed ran as an admin account) writing from an import source.
 delete from public.dir_place_actions a where a.actor_id='c0a7f0e5-0000-4000-8000-000000000536'::uuid
  or (a.input#>>'{source,id}') in(select id from public.dir_data_sources where kind in('osm','official','partner','web'));
 get diagnostics n=row_count;insert into trim_result values('dir_place_actions deleted (system/import receipts)',n);
end $$;
do $$declare r record;n bigint;begin
 for r in select * from trim_fk where pred is not null and tbl not in('dir_import_rows','dir_import_extra_rows','public.dir_import_rows','public.dir_import_extra_rows') loop
  execute format('delete from %s t where t.%I is not null and not exists(select 1 from trim_keep k where k.id=t.%I)',r.tbl,r.col,r.col);
  get diagnostics n=row_count;insert into trim_result values(r.tbl||'.'||r.col||' deleted',n);
 end loop;
 delete from public.dir_places p where not exists(select 1 from trim_keep k where k.id=p.id);
 get diagnostics n=row_count;insert into trim_result values('dir_places deleted',n);
end $$;
do $$declare r record;begin for r in select * from trim_trg loop execute format('alter table %s enable trigger %I',r.tbl,r.tg);end loop;end $$;
\echo '== Result'
select * from trim_result;
select (select count(*) from public.dir_places) places_after,(select count(*) from public.dir_place_actions) actions_after,
       (select count(*) from public.dir_field_provenance) provenance_after,(select count(*) from public.dir_place_history) history_after,
       (select count(*) from public.dir_place_media) media_after;
\echo '== Kept slugs (sample)'
select p.slug,p.vertical_id,p.admin_area_1,p.status,k.why from trim_keep k join public.dir_places p on p.id=k.id order by k.why,p.vertical_id,p.slug;

\if :apply
commit;
\echo 'APPLIED: committed.'
\else
rollback;
\echo 'DRY RUN: rolled back, nothing changed.'
\endif
