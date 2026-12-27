-- Undo 912 (docs/infra/lo-del-dueno-primero-d1.md), before that of 911. First `about` of `ficha` in 0 in D1, and `pending_writes` without any `dir_place_about`: what is still there could no longer
-- reach this database. No description is touched. The copy of `ficha` is compared whole again.
begin;
set local lock_timeout='5s';
drop function if exists public.apply_dir_place_about(jsonb,jsonb);
update public.area_sync_tables set cols=array(select c from unnest(cols) with ordinality x(c,n) where c<>'revision' order by n) where tbl='dir_place_about';
update public.area_sync_state set read_at=null where area='ficha';
do $$ declare t record;args text;changed text;begin
 select * into strict t from public.area_sync_tables where tbl='dir_place_about';
 select quote_literal(t.area)||string_agg(','||quote_literal(c),'' order by n) into args from unnest(t.keys) with ordinality x(c,n);
 select '('||string_agg(format('old.%I',c),',' order by n)||') is distinct from ('||string_agg(format('new.%I',c),',' order by n)||')' into changed from unnest(t.cols) with ordinality x(c,n);
 drop trigger area_sync_note_update on public.dir_place_about;
 execute format('create trigger area_sync_note_update after update on public.dir_place_about for each row when (%s) execute function public.area_sync_note_row(%s)',changed,args);
end $$;
notify pgrst,'reload schema';
commit;
