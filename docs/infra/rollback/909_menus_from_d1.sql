-- Undo 909 (docs/infra/menu-primero-d1.md), before that of 904 and 812. First PLACE_D1_WRITE in 0 and deployed, and `pending_writes` without anything of `ficha` in D1: what is still
-- there could no longer reach this database. No menu is touched. The copy of `ficha` is compared whole again.
begin;
set local lock_timeout='5s';
drop function if exists public.apply_pro_menu_items(jsonb,jsonb);
drop function if exists public.apply_pro_menu_sections(jsonb,jsonb);
drop function if exists public.apply_pro_menu_settings(jsonb,jsonb);
drop function if exists public.pro_menu_change_noted(uuid,jsonb,text,text,uuid,jsonb,jsonb);
drop function if exists public.pro_menu_change_allowed(uuid,jsonb);
update public.area_sync_tables set cols=array(select c from unnest(cols) with ordinality x(c,n) where c not in('revision','menu_version','origin') order by n) where tbl in('pro_menu_settings','pro_menu_sections','pro_menu_items');
update public.area_sync_state set read_at=null where area='ficha';
do $$ declare t record;args text;changed text;begin
 for t in select * from public.area_sync_tables where tbl in('pro_menu_settings','pro_menu_sections','pro_menu_items') loop
  select quote_literal(t.area)||string_agg(','||quote_literal(c),'' order by n) into args from unnest(t.keys) with ordinality x(c,n);
  select '('||string_agg(format('old.%I',c),',' order by n)||') is distinct from ('||string_agg(format('new.%I',c),',' order by n)||')' into changed from unnest(t.cols) with ordinality x(c,n);
  execute format('drop trigger area_sync_note_update on public.%I',t.tbl);
  execute format('create trigger area_sync_note_update after update on public.%I for each row when (%s) execute function public.area_sync_note_row(%s)',t.tbl,changed,args);
 end loop;
end $$;
notify pgrst,'reload schema';
commit;
