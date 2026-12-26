-- 820 (2026-12-24): one more area of the private copy, `tableros` (docs/infra/tableros-d1.md). Needs 814 and 775; independent of 815 to 819.
--  board_jobs, board_offers, board_requests: what anyone sees today of a job, a promotion and a request that are on their board now, with who
--  published it (name, photo, address of the profile, verified or not) and whether it can be contacted: yes or no, never the number.
--  What is closed, paused, retired, of a blocked account or past its last day leaves the view, and with that the copy.
-- Never sent: phone, WhatsApp and e-mail, a salary that its owner hides, drafts, what waits for approval, requests for one professional only,
-- applications, proposals, photos of a request, notes of the team, and who saved what.
-- No table changes, and nothing changes for the current readers or for the areas already copied. Service role only.
-- Undo: docs/infra/rollback/820_board_copies.sql (before that of 814).
begin;
set local lock_timeout='5s';

-- `page` is the row as the pages read it, with whoever published it as the API embeds it. `ends_on`: its last day, in Costa Rica; whoever reads
-- the copy looks at the clock.
create view public.board_jobs with(security_invoker=true) as
 select j.id,coalesce(p.profile_id,e.profile_id) owner_id,j.created_at,j.application_deadline ends_on,
  jsonb_build_object('id',j.id,'employer_id',j.employer_id,'employer_profile_id',j.employer_profile_id,'service_category_id',j.service_category_id,'duration_label',j.duration_label,'experience_level',j.experience_level,
   'title',j.title,'description',j.description,'responsibilities',j.responsibilities,'requirements',j.requirements,'benefits',j.benefits,'employment_type',j.employment_type,'workplace_type',j.workplace_type,
   'provincia_id',j.provincia_id,'canton_id',j.canton_id,'location_label',j.location_label,'salary_min',case when j.show_salary then j.salary_min end,'salary_max',case when j.show_salary then j.salary_max end,
   'salary_period',j.salary_period,'currency',j.currency,'show_salary',j.show_salary,'openings',j.openings,'application_deadline',j.application_deadline,'status',j.status,'created_at',j.created_at,'updated_at',j.updated_at,
   'screening_questions',j.screening_questions)
  ||jsonb_build_object('professionals',case when p.id is not null then jsonb_build_object('profile_id',p.profile_id,'slug',p.slug,'business_name',p.business_name,'verification_status',p.verification_status,'profiles',jsonb_build_object('full_name',o.full_name,'avatar_url',o.avatar_url)) end,
   'employer_profiles',case when e.id is not null then jsonb_build_object('id',e.id,'profile_id',e.profile_id,'display_name',e.display_name,'location_label',e.location_label) end,
   'contact',jsonb_build_object('number',coalesce(j.contact_whatsapp,'')~'\S','whatsapp',coalesce(p.whatsapp,'')~'\S','calls',coalesce(p.allow_phone_call,false) and coalesce(nullif(p.call_phone,''),p.whatsapp,'')~'\S')) page
 from public.job_posts j left join public.professionals p on p.id=j.employer_id left join public.profiles o on o.id=p.profile_id left join public.employer_profiles e on e.id=j.employer_profile_id
 where j.status='published' and(j.application_deadline is null or j.application_deadline>=(now() at time zone 'America/Costa_Rica')::date)
  and not coalesce(p.is_banned,false) and coalesce(p.profile_id,e.profile_id) is not null
  and not exists(select 1 from public.moderation_holds h where h.target_type='job' and h.target_id=j.id and h.active);
create view public.board_offers with(security_invoker=true) as
 select f.id,p.profile_id owner_id,f.created_at,f.valid_until ends_on,
  jsonb_build_object('id',f.id,'professional_id',f.professional_id,'service_category_id',f.service_category_id,'title',f.title,'description',f.description,'offer_type',f.offer_type,'service_label',f.service_label,'image_urls',f.image_urls,
   'price_now',f.price_now,'price_before',f.price_before,'currency',f.currency,'price_unit',f.price_unit,'location_label',f.location_label,'valid_until',f.valid_until,'quantity_available',f.quantity_available,'status',f.status,
   'created_at',f.created_at,'updated_at',f.updated_at,
   'professionals',jsonb_build_object('profile_id',p.profile_id,'slug',p.slug,'business_name',p.business_name,'verification_status',p.verification_status,'profiles',jsonb_build_object('full_name',o.full_name,'avatar_url',o.avatar_url)),
   'contact',jsonb_build_object('number',coalesce(f.contact_whatsapp,'')~'\S','whatsapp',coalesce(p.whatsapp,'')~'\S','calls',coalesce(p.allow_phone_call,false) and coalesce(nullif(p.call_phone,''),p.whatsapp,'')~'\S')) page
 from public.professional_offers f join public.professionals p on p.id=f.professional_id join public.profiles o on o.id=p.profile_id
 where f.status='published' and(f.valid_until is null or f.valid_until>=(now() at time zone 'America/Costa_Rica')::date) and not coalesce(p.is_banned,false)
  and not exists(select 1 from public.moderation_holds h where h.target_type='offer' and h.target_id=f.id and h.active);
-- The name kept when it was published is only sent when the account has none, as the board uses it.
create view public.board_requests with(security_invoker=true) as
 select r.id,r.client_id owner_id,r.created_at,
  jsonb_build_object('id',r.id,'title',r.title,'description',r.description,'category_id',r.category_id,'provincia_id',r.provincia_id,'canton_id',r.canton_id,'created_at',r.created_at,'client_id',r.client_id,'status',r.status,
   'client_name_snapshot',case when coalesce(c.full_name,'')='' then r.client_name_snapshot end,'allow_direct_contact',r.allow_direct_contact,'allow_phone_contact',r.allow_phone_contact,'contact_mode',r.contact_mode,'guided_answers',r.guided_answers,
   'account',jsonb_build_object('full_name',c.full_name,'avatar_url',c.avatar_url,'client_identity_status',c.client_identity_status)) page
 from public.projects r join public.profiles c on c.id=r.client_id
 where r.status='open' and r.allow_direct_contact and r.target_professional_id is null
  and not exists(select 1 from public.moderation_holds h where h.target_type='project' and h.target_id=r.id and h.active);

insert into public.area_sync_tables(tbl,area,keys,cols) values
 ('board_jobs','tableros','{id}','{id,owner_id,created_at,ends_on,page}'),
 ('board_offers','tableros','{id}','{id,owner_id,created_at,ends_on,page}'),
 ('board_requests','tableros','{id}','{id,owner_id,created_at,page}');
insert into public.area_sync_state(area) values('tableros');

-- A change of whoever published touches what is on the boards; a decision of the team, the publication it is about.
create function public.area_sync_note_board() returns trigger language plpgsql security definer set search_path=public,pg_temp as $$
declare r jsonb:=case tg_op when 'DELETE' then to_jsonb(old) else to_jsonb(new) end;
begin
 if not public.area_sync_active('tableros') then return null;end if;
 if tg_table_name='moderation_holds' then
  insert into public.area_sync_log(area,tbl,k) select 'tableros',x.v,jsonb_build_array(r->'target_id')::text from(values('job','board_jobs'),('offer','board_offers'),('project','board_requests')) x(t,v) where x.t=r->>'target_type';
 elsif tg_table_name='employer_profiles' then
  insert into public.area_sync_log(area,tbl,k) select 'tableros','board_jobs',jsonb_build_array(j.id)::text from public.job_posts j where j.employer_profile_id=(r->>'id')::uuid and j.status='published';
 else
  insert into public.area_sync_log(area,tbl,k)
   select 'tableros','board_jobs',jsonb_build_array(j.id)::text from public.professionals p join public.job_posts j on j.employer_id=p.id and j.status='published' where case tg_table_name when 'professionals' then p.id=(r->>'id')::uuid else p.profile_id=(r->>'id')::uuid end
   union all select 'tableros','board_offers',jsonb_build_array(f.id)::text from public.professionals p join public.professional_offers f on f.professional_id=p.id and f.status='published' where case tg_table_name when 'professionals' then p.id=(r->>'id')::uuid else p.profile_id=(r->>'id')::uuid end;
  if tg_table_name='profiles' then
   insert into public.area_sync_log(area,tbl,k) select 'tableros','board_requests',jsonb_build_array(q.id)::text from public.projects q where q.client_id=(r->>'id')::uuid and q.status='open';end if;
 end if;
 return null;
end $$;
revoke all on function public.area_sync_note_board() from public,anon,authenticated;

do $$ declare t record;changed text;begin
 for t in select * from(values
   ('job_posts','board_jobs','{employer_id,employer_profile_id,service_category_id,duration_label,experience_level,title,description,responsibilities,requirements,benefits,employment_type,workplace_type,provincia_id,canton_id,location_label,salary_min,salary_max,salary_period,currency,show_salary,openings,application_deadline,status,created_at,updated_at,screening_questions,contact_whatsapp}'::text[]),
   ('professional_offers','board_offers','{professional_id,service_category_id,title,description,offer_type,service_label,image_urls,price_now,price_before,currency,price_unit,location_label,valid_until,quantity_available,status,created_at,updated_at,contact_whatsapp}'),
   ('projects','board_requests','{client_id,title,description,category_id,provincia_id,canton_id,created_at,status,client_name_snapshot,allow_direct_contact,allow_phone_contact,contact_mode,guided_answers,target_professional_id}')) x(src,view,watched) loop
  select '('||string_agg(format('old.%I',c),',' order by n)||') is distinct from ('||string_agg(format('new.%I',c),',' order by n)||')' into changed from unnest(t.watched) with ordinality x(c,n);
  execute format('create trigger area_sync_board_insert after insert on public.%I referencing new table as changed for each statement execute function public.area_sync_note_view(%L,''id'')',t.src,t.view);
  execute format('create trigger area_sync_board_update after update on public.%I for each row when(%s) execute function public.area_sync_note_view(%L,''id'')',t.src,changed,t.view);
  execute format('create trigger area_sync_board_delete after delete on public.%I referencing old table as changed for each statement execute function public.area_sync_note_view(%L,''id'')',t.src,t.view);
 end loop;
end $$;
create trigger area_sync_board after update on public.professionals for each row
 when((old.profile_id,old.is_banned,old.slug,old.business_name,old.verification_status,old.whatsapp,old.call_phone,old.allow_phone_call) is distinct from (new.profile_id,new.is_banned,new.slug,new.business_name,new.verification_status,new.whatsapp,new.call_phone,new.allow_phone_call))
 execute function public.area_sync_note_board();
create trigger area_sync_board after update on public.profiles for each row when((old.full_name,old.avatar_url,old.client_identity_status) is distinct from (new.full_name,new.avatar_url,new.client_identity_status)) execute function public.area_sync_note_board();
create trigger area_sync_board after update on public.employer_profiles for each row when((old.profile_id,old.display_name,old.location_label) is distinct from (new.profile_id,new.display_name,new.location_label)) execute function public.area_sync_note_board();
create trigger area_sync_board after insert or update or delete on public.moderation_holds for each row execute function public.area_sync_note_board();

revoke all on public.board_jobs,public.board_offers,public.board_requests from public,anon,authenticated,service_role;
grant select on public.board_jobs,public.board_offers,public.board_requests to service_role;
notify pgrst,'reload schema';
commit;
