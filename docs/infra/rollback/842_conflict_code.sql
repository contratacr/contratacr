-- Undo 842 (docs/infra/codigo-de-conflicto.md): the functions say 40001 again. The application understands both codes, so it needs no deployment.
-- It changes every function that says PT409, also those of a later migration. If an earlier migration is undone after 842, its undo brings back the old
-- code: apply 842 again.
begin;
set local lock_timeout='5s';
set local search_path='';
set local check_function_bodies=off;

do $change$
declare
 f record;def text;want text;was jsonb;now_ jsonb;src text;n integer:=0;
 -- The places where the code is a code: errcode='...', sqlstate '...' and the one function that reads it (p_state='...').
 form constant text:='(\m(?:errcode\s*:?=|p_state\s*=|sqlstate)\s*)''PT409''';
begin
 for f in
  select p.oid,p.prosrc from pg_catalog.pg_proc p
  where p.pronamespace='public'::regnamespace and p.prosrc ~* form
   and not exists(select 1 from pg_catalog.pg_depend d where d.classid='pg_catalog.pg_proc'::regclass and d.objid=p.oid and d.deptype='e')
  order by p.oid
 loop
  want:=regexp_replace(f.prosrc,form,'\1''40001''','gi');
  -- proargdefaults keeps positions inside the statement that created it; the arguments are compared as text.
  select to_jsonb(p)-'prosrc'-'proargdefaults'||jsonb_build_object('args',pg_get_function_arguments(p.oid),'note',obj_description(p.oid,'pg_proc'))
   into was from pg_catalog.pg_proc p where p.oid=f.oid;
  def:=pg_get_functiondef(f.oid);
  execute regexp_replace(def,form,'\1''40001''','gi');
  select p.prosrc,to_jsonb(p)-'prosrc'-'proargdefaults'||jsonb_build_object('args',pg_get_function_arguments(p.oid),'note',obj_description(p.oid,'pg_proc'))
   into src,now_ from pg_catalog.pg_proc p where p.oid=f.oid;
  if src is distinct from want or now_ is distinct from was then raise exception 'undo 842: % did not keep everything else',f.oid::regprocedure;end if;
  n:=n+1;
 end loop;
 raise notice 'undo 842: % functions changed',n;
end $change$;
notify pgrst,'reload schema';
commit;
