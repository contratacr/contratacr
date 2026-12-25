-- 842 (2026-12-25): a conflict ("the data changed, reload") is answered at once (docs/infra/codigo-de-conflicto.md). Needs nothing; goes after 841.
-- The functions said it with 40001, the code PostgreSQL keeps for its own serialization failures, which the API may retry. They now say PT409: the API
-- answers 409 with the same message, detail and hint. Only that code changes: body, owner, permissions, security, search_path and comments stay, and
-- each function is compared with what it was. If one does not match, nothing is applied.
-- It works on the functions that exist, not on old migrations, and may be repeated. The application understands both codes; deploy it first.
-- No table is touched or locked. Undo: docs/infra/rollback/842_conflict_code.sql
begin;
set local lock_timeout='5s';
set local search_path='';
set local check_function_bodies=off;

do $change$
declare
 f record;def text;want text;was jsonb;now_ jsonb;src text;n integer:=0;
 -- The places where the code is a code: errcode='...', sqlstate '...' and the one function that reads it (p_state='...').
 form constant text:='(\m(?:errcode\s*:?=|p_state\s*=|sqlstate)\s*)''40001''';
begin
 for f in
  select p.oid,p.prosrc from pg_catalog.pg_proc p
  where p.pronamespace='public'::regnamespace and p.prosrc ~* form
   and not exists(select 1 from pg_catalog.pg_depend d where d.classid='pg_catalog.pg_proc'::regclass and d.objid=p.oid and d.deptype='e')
  order by p.oid
 loop
  want:=regexp_replace(f.prosrc,form,'\1''PT409''','gi');
  -- proargdefaults keeps positions inside the statement that created it; the arguments are compared as text.
  select to_jsonb(p)-'prosrc'-'proargdefaults'||jsonb_build_object('args',pg_get_function_arguments(p.oid),'note',obj_description(p.oid,'pg_proc'))
   into was from pg_catalog.pg_proc p where p.oid=f.oid;
  def:=pg_get_functiondef(f.oid);
  execute regexp_replace(def,form,'\1''PT409''','gi');
  select p.prosrc,to_jsonb(p)-'prosrc'-'proargdefaults'||jsonb_build_object('args',pg_get_function_arguments(p.oid),'note',obj_description(p.oid,'pg_proc'))
   into src,now_ from pg_catalog.pg_proc p where p.oid=f.oid;
  if src is distinct from want or now_ is distinct from was then raise exception '842: % did not keep everything else',f.oid::regprocedure;end if;
  n:=n+1;
 end loop;
 for f in select p.oid from pg_catalog.pg_proc p where p.pronamespace='public'::regnamespace and (p.prosrc like '%''40001''%' or p.prosrc ~* 'serialization_failure')
   and not exists(select 1 from pg_catalog.pg_depend d where d.classid='pg_catalog.pg_proc'::regclass and d.objid=p.oid and d.deptype='e') loop
  raise exception '842: % still uses the old code in a way this migration does not know',f.oid::regprocedure;
 end loop;
 raise notice '842: % functions changed',n;
end $change$;
notify pgrst,'reload schema';
commit;
