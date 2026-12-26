-- 826 (2026-12-25): what a client asked for and the proposals to it also reach the copy in Cloudflare D1 (docs/infra/solicitudes-d1.md).
-- Only the columns that their screens show. Never sent: phone and e-mail of the client, who the request is for and their date of birth,
-- budget, notes and origin of a row, or the name and e-mail kept with a proposal. Of a photo, only its address.
-- No table changes. The same design as 809: one short note per row whose copied columns changed, in the same transaction, so what only
-- SQL writes (a decision of the team, the deletion of an account) counts too. Needs 809. Service role only.
-- It waits here until it is applied; then it moves to supabase/migrations. Undo: docs/infra/rollback/826_request_copies.sql
begin;
set local lock_timeout='5s';

insert into public.area_sync_tables(tbl,area,keys,cols) values
 ('projects','solicitudes','{id}','{id,client_id,category_id,title,description,provincia_id,canton_id,photo_urls,status,created_at,updated_at,work_done_at,completed_at,accepted_professional_id,archived_by_client,allow_direct_contact,contact_mode,guided_answers,target_professional_id,client_name_snapshot}'),
 ('proposals','solicitudes','{id}','{id,project_id,professional_id,price,price_max,needs_visit,start_when,message,status,created_at,withdrawn_at}');
insert into public.area_sync_state(area) values('solicitudes');

do $$ declare t record;args text;changed text;begin
 for t in select * from public.area_sync_tables where area='solicitudes' loop
  select quote_literal(t.area)||string_agg(','||quote_literal(c),'' order by n) into args from unnest(t.keys) with ordinality x(c,n);
  select '('||string_agg(format('old.%I',c),',' order by n)||') is distinct from ('||string_agg(format('new.%I',c),',' order by n)||')' into changed from unnest(t.cols) with ordinality x(c,n);
  execute format('create trigger area_sync_note_insert after insert on public.%I referencing new table as changed for each statement execute function public.area_sync_note(%s)',t.tbl,args);
  execute format('create trigger area_sync_note_update after update on public.%I for each row when (%s) execute function public.area_sync_note_row(%s)',t.tbl,changed,args);
  execute format('create trigger area_sync_note_delete after delete on public.%I referencing old table as changed for each statement execute function public.area_sync_note(%s)',t.tbl,args);
 end loop;
end $$;
notify pgrst,'reload schema';
commit;
