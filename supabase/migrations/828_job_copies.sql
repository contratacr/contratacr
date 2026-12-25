-- 828 (2026-12-25): the jobs that each person published, in any state, and the applications to them also reach the copy in Cloudflare D1
-- (docs/infra/empleos-d1.md). Only the columns that their lists show. Never sent: the number of a job or who approved it, and of an application
-- its résumé, letters, files, e-mail, phone and links; `cv_source` and `letter_source` only say that there is a document.
-- No table changes. The same design as 809: one short note per row whose copied columns changed, in the same transaction, so what only
-- SQL writes (a decision of the team, the deletion of an account) counts too. Needs 809, and 660 and 775 for the columns. Service role only.
-- It waits here until it is applied; then it moves to supabase/migrations. Undo: docs/infra/rollback/828_job_copies.sql
begin;
set local lock_timeout='5s';

insert into public.area_sync_tables(tbl,area,keys,cols) values
 ('job_posts','empleos','{id}','{id,employer_id,employer_profile_id,service_category_id,duration_label,experience_level,title,description,responsibilities,requirements,benefits,employment_type,workplace_type,provincia_id,canton_id,location_label,salary_min,salary_max,salary_period,currency,show_salary,openings,application_deadline,status,created_at,updated_at,screening_questions,approved_at,review_note}'),
 ('job_applications','empleos','{id}','{id,job_id,applicant_id,status,created_at,note,answers,cv_source,letter_source,conversation_id}');
insert into public.area_sync_state(area) values('empleos');

do $$ declare t record;args text;changed text;begin
 for t in select * from public.area_sync_tables where area='empleos' loop
  select quote_literal(t.area)||string_agg(','||quote_literal(c),'' order by n) into args from unnest(t.keys) with ordinality x(c,n);
  select '('||string_agg(format('old.%I',c),',' order by n)||') is distinct from ('||string_agg(format('new.%I',c),',' order by n)||')' into changed from unnest(t.cols) with ordinality x(c,n);
  execute format('create trigger area_sync_note_insert after insert on public.%I referencing new table as changed for each statement execute function public.area_sync_note(%s)',t.tbl,args);
  execute format('create trigger area_sync_note_update after update on public.%I for each row when (%s) execute function public.area_sync_note_row(%s)',t.tbl,changed,args);
  execute format('create trigger area_sync_note_delete after delete on public.%I referencing old table as changed for each statement execute function public.area_sync_note(%s)',t.tbl,args);
 end loop;
end $$;
notify pgrst,'reload schema';
commit;
