-- 934 (2026-12-27): the boards of 820 leave out what a closed account published, as they already do with a suspended one (docs/infra/tableros-d1.md).
-- No publication is changed or deleted: when the account opens again they are back. Needs only 820; independent of 845 to 933.
-- Undo: docs/infra/rollback/934_boards_closed_accounts.sql (before that of 820).
begin;
set local lock_timeout='5s';

-- `page` is the row as the pages read it, with whoever published it as the API embeds it. `ends_on`: its last day, in Costa Rica; whoever reads
-- the copy looks at the clock.
create or replace view public.board_jobs with(security_invoker=true) as
 select j.id,coalesce(p.profile_id,e.profile_id) owner_id,j.created_at,j.application_deadline ends_on,
  jsonb_build_object('id',j.id,'employer_id',j.employer_id,'employer_profile_id',j.employer_profile_id,'service_category_id',j.service_category_id,'duration_label',j.duration_label,'experience_level',j.experience_level,
   'title',j.title,'description',j.description,'responsibilities',j.responsibilities,'requirements',j.requirements,'benefits',j.benefits,'employment_type',j.employment_type,'workplace_type',j.workplace_type,
   'provincia_id',j.provincia_id,'canton_id',j.canton_id,'location_label',j.location_label,'salary_min',case when j.show_salary then j.salary_min end,'salary_max',case when j.show_salary then j.salary_max end,
   'salary_period',j.salary_period,'currency',j.currency,'show_salary',j.show_salary,'openings',j.openings,'application_deadline',j.application_deadline,'status',j.status,'created_at',j.created_at,'updated_at',j.updated_at,
   'screening_questions',j.screening_questions)
  ||jsonb_build_object('professionals',case when p.id is not null then jsonb_build_object('profile_id',p.profile_id,'slug',p.slug,'business_name',p.business_name,'verification_status',p.verification_status,'profiles',jsonb_build_object('full_name',o.full_name,'avatar_url',o.avatar_url)) end,
   'employer_profiles',case when e.id is not null then jsonb_build_object('id',e.id,'profile_id',e.profile_id,'display_name',e.display_name,'location_label',e.location_label) end,
   'contact',jsonb_build_object('number',coalesce(j.contact_whatsapp,'')~'\S','whatsapp',coalesce(p.whatsapp,'')~'\S','calls',coalesce(p.allow_phone_call,false) and coalesce(nullif(p.call_phone,''),p.whatsapp,'')~'\S')) page
 from public.job_posts j left join public.professionals p on p.id=j.employer_id left join public.profiles o on o.id=p.profile_id left join public.employer_profiles e on e.id=j.employer_profile_id left join public.profiles k on k.id=e.profile_id
 where j.status='published' and(j.application_deadline is null or j.application_deadline>=(now() at time zone 'America/Costa_Rica')::date)
  and not coalesce(p.is_banned,false) and not coalesce(o.is_disabled,false) and not coalesce(k.is_disabled,false) and coalesce(p.profile_id,e.profile_id) is not null
  and not exists(select 1 from public.moderation_holds h where h.target_type='job' and h.target_id=j.id and h.active);
create or replace view public.board_offers with(security_invoker=true) as
 select f.id,p.profile_id owner_id,f.created_at,f.valid_until ends_on,
  jsonb_build_object('id',f.id,'professional_id',f.professional_id,'service_category_id',f.service_category_id,'title',f.title,'description',f.description,'offer_type',f.offer_type,'service_label',f.service_label,'image_urls',f.image_urls,
   'price_now',f.price_now,'price_before',f.price_before,'currency',f.currency,'price_unit',f.price_unit,'location_label',f.location_label,'valid_until',f.valid_until,'quantity_available',f.quantity_available,'status',f.status,
   'created_at',f.created_at,'updated_at',f.updated_at,
   'professionals',jsonb_build_object('profile_id',p.profile_id,'slug',p.slug,'business_name',p.business_name,'verification_status',p.verification_status,'profiles',jsonb_build_object('full_name',o.full_name,'avatar_url',o.avatar_url)),
   'contact',jsonb_build_object('number',coalesce(f.contact_whatsapp,'')~'\S','whatsapp',coalesce(p.whatsapp,'')~'\S','calls',coalesce(p.allow_phone_call,false) and coalesce(nullif(p.call_phone,''),p.whatsapp,'')~'\S')) page
 from public.professional_offers f join public.professionals p on p.id=f.professional_id join public.profiles o on o.id=p.profile_id
 where f.status='published' and(f.valid_until is null or f.valid_until>=(now() at time zone 'America/Costa_Rica')::date) and not coalesce(p.is_banned,false) and not coalesce(o.is_disabled,false)
  and not exists(select 1 from public.moderation_holds h where h.target_type='offer' and h.target_id=f.id and h.active);
-- The name kept when it was published is only sent when the account has none, as the board uses it.
create or replace view public.board_requests with(security_invoker=true) as
 select r.id,r.client_id owner_id,r.created_at,
  jsonb_build_object('id',r.id,'title',r.title,'description',r.description,'category_id',r.category_id,'provincia_id',r.provincia_id,'canton_id',r.canton_id,'created_at',r.created_at,'client_id',r.client_id,'status',r.status,
   'client_name_snapshot',case when coalesce(c.full_name,'')='' then r.client_name_snapshot end,'allow_direct_contact',r.allow_direct_contact,'allow_phone_contact',r.allow_phone_contact,'contact_mode',r.contact_mode,'guided_answers',r.guided_answers,
   'account',jsonb_build_object('full_name',c.full_name,'avatar_url',c.avatar_url,'client_identity_status',c.client_identity_status)) page
 from public.projects r join public.profiles c on c.id=r.client_id
 where r.status='open' and r.allow_direct_contact and r.target_professional_id is null and not coalesce(c.is_disabled,false)
  and not exists(select 1 from public.moderation_holds h where h.target_type='project' and h.target_id=r.id and h.active);

-- Closing or opening an account touches what it has on the boards; also the jobs of a client who hires.
create or replace function public.area_sync_note_board() returns trigger language plpgsql security definer set search_path=public,pg_temp as $$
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
   insert into public.area_sync_log(area,tbl,k) select 'tableros','board_requests',jsonb_build_array(q.id)::text from public.projects q where q.client_id=(r->>'id')::uuid and q.status='open'
    union all select 'tableros','board_jobs',jsonb_build_array(j.id)::text from public.employer_profiles e join public.job_posts j on j.employer_profile_id=e.id and j.status='published' where e.profile_id=(r->>'id')::uuid and to_jsonb(old)->>'is_disabled' is distinct from r->>'is_disabled';end if;
 end if;
 return null;
end $$;

drop trigger if exists area_sync_board on public.profiles;
create trigger area_sync_board after update on public.profiles for each row when((old.full_name,old.avatar_url,old.client_identity_status,old.is_disabled) is distinct from (new.full_name,new.avatar_url,new.client_identity_status,new.is_disabled)) execute function public.area_sync_note_board();

-- What is already copied of an account that is closed (or that comes back with this change) is looked at again with the next minute.
insert into public.area_sync_log(area,tbl,k)
 select 'tableros',x.v,jsonb_build_array(x.id)::text from public.profiles f cross join lateral(
  select 'board_jobs' v,j.id from public.professionals p join public.job_posts j on j.employer_id=p.id where p.profile_id=f.id and j.status='published'
  union all select 'board_jobs',j.id from public.employer_profiles e join public.job_posts j on j.employer_profile_id=e.id where e.profile_id=f.id and j.status='published'
  union all select 'board_offers',o.id from public.professionals p join public.professional_offers o on o.professional_id=p.id where p.profile_id=f.id and o.status='published'
  union all select 'board_requests',q.id from public.projects q where q.client_id=f.id and q.status='open') x
 where f.is_disabled and public.area_sync_active('tableros');
notify pgrst,'reload schema';
commit;
