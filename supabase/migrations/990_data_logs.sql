-- 990 (2026-12-31): the errors and the record of actions can be saved in D1 (docs/infra/puerta-de-datos.md, src/lib/datos/registros). Needs 987. Off: nothing is closed until datos_areas says so.
--  * client_errors is closed with the area; the trigger that tells its copy (808) goes on with what the mirror brings.
--  * user_action_audit is shared and never closed: only the rows of the site (they say their request) go through D1. The triggers and the deletion of an account go on writing theirs here.
--  * datos_registros_de: which rows of the site finalize_account_deletion (166) takes something from, and what, so that D1 takes the same from its own before. It only reads.
-- Undo: docs/infra/rollback/990_data_logs.sql.
begin;
set local lock_timeout='5s';
insert into public.datos_tablas(tabla,area,siguen) values('client_errors','registros','{area_sync_note}');
insert into public.datos_tablas(tabla,area,compartida,parte) values('user_action_audit','registros',true,'d.request_method is not null');
create function public.datos_registros_de(p_user uuid) returns jsonb language plpgsql stable security definer set search_path='' as $$
declare emails text[];pros uuid[];projects uuid[];jobs uuid[];ids uuid[];
begin
 -- The same accounts, numbers and e-mails as finalize_account_deletion.
 select coalesce(array_agg(distinct k.email),'{}') into emails from(
  select nullif(lower(trim(coalesce(p.email,u.email,''))),'') as email from auth.users u left join public.profiles p on p.id=u.id where u.id=p_user
  union select nullif(lower(trim(a.before_data->>'email')),'') from public.user_action_audit a where a.entity_table='profiles' and a.entity_id=p_user::text
  union select nullif(lower(trim(a.after_data->>'email')),'') from public.user_action_audit a where a.entity_table='profiles' and a.entity_id=p_user::text
 ) k where k.email is not null;
 select coalesce(array_agg(id),'{}') into pros from public.professionals where profile_id=p_user;
 select coalesce(array_agg(id),'{}') into projects from public.projects where client_id=p_user;
 select coalesce(array_agg(id),'{}') into jobs from public.job_posts where employer_id=any(pros);
 ids:=pros||projects||jobs
  ||array(select id from public.bookings where client_id=p_user or professional_id=any(pros))
  ||array(select id from public.proposals where professional_id=any(pros) or project_id=any(projects))
  ||array(select id from public.job_applications where applicant_id=p_user or job_id=any(jobs))
  ||array(select id from public.professional_offers where professional_id=any(pros))
  ||array(select id from public.professional_activity where professional_id=any(pros))
  ||array(select id from public.professional_follows where follower_id=p_user or professional_id=any(pros))
  ||array(select id from public.reviews where client_id=p_user or professional_id=any(pros));
 ids:=ids||array(select id from public.reports where reported_client_id=p_user or professional_id=any(pros) or reporter_professional_id=any(pros) or lower(reporter_email)=any(emails))
  ||array(select id from public.support_tickets where user_id=p_user)
  ||array(select id from public.direct_conversations where client_id=p_user or professional_profile_id=p_user)
  ||array(select id from public.whatsapp_contact_followups where client_id=p_user or professional_id=any(pros));
 return(with said as(
  select a.id,a.actor_user_id is not distinct from p_user actor,a.entity_owner_user_id is not distinct from p_user owner,
   a.entity_id is null or a.entity_id=p_user::text or a.entity_id=any(ids::text[]) entity,
   exists(select 1 from unnest(ids||p_user) x where strpos(coalesce(a.request_path,''),x::text)>0) or exists(select 1 from unnest(emails) x where strpos(lower(coalesce(a.request_path,'')),x)>0) path,
   exists(select 1 from unnest(ids||p_user) x where strpos(coalesce(a.referer,''),x::text)>0) or exists(select 1 from unnest(emails) x where strpos(lower(coalesce(a.referer,'')),x)>0) referer,
   a.entity_id=p_user::text or exists(select 1 from unnest(ids) x where a.entity_id=x::text)
    or exists(select 1 from unnest(ids||p_user) x where a.before_data::text like '%'||x::text||'%' or a.after_data::text like '%'||x::text||'%' or a.metadata::text like '%'||x::text||'%')
    or exists(select 1 from unnest(emails) x where strpos(lower(coalesce(a.before_data::text,'')),x)>0 or strpos(lower(coalesce(a.after_data::text,'')),x)>0 or strpos(lower(coalesce(a.metadata::text,'')),x)>0) dentro
  from public.user_action_audit a where a.request_method is not null)
  select coalesce(jsonb_agg(jsonb_build_object('id',id,'actor',actor,'owner',owner,'entity',entity,'path',path,'referer',referer)),'[]') from said where actor or owner or path or referer or dentro);
end $$;
revoke all on function public.datos_registros_de(uuid) from public,anon,authenticated;grant execute on function public.datos_registros_de(uuid) to service_role;
notify pgrst,'reload schema';
commit;
