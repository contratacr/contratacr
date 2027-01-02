-- 993 (2026-12-30): moderation while publications are saved in D1 (docs/infra/moderacion-en-d1.md). Needs 987. Off: the marks follow the decisions of always, and nobody looks at them.
--  * moderation_marks: who is restricted and what is taken down, without reasons. It is what goes to D1. While it is here, its triggers keep it; while it is there, the mirror does, and whoever decides
--    without going through D1 is refused: nothing is taken down in one place and not in the other.
--  * moderate_content_once: the decision, with its number. The same number again answers what was decided and writes nothing: one line of history.
--  * moderation_begin and moderation_finish are functions of D1. The ones here say that the area is in Supabase.
--  * account_deletion_refs: what finalize_account_deletion takes out by the numbers of the publications of an account. An area of D1 leaves without them before it runs, and it would find none.
-- Undo: docs/infra/rollback/993_data_moderation.sql.
begin;
set local lock_timeout='5s';
create table public.moderation_marks(kind text not null constraint moderation_marks_kind_check check(kind in('project','job','offer','professional','account','review')),id uuid not null,retenida boolean not null default false,hasta timestamptz,
 accion uuid,que text,estado jsonb,at timestamptz not null default now(),primary key(kind,id),constraint moderation_marks_check check((accion is null)=(que is null)));
alter table public.moderation_marks enable row level security;
revoke all on public.moderation_marks from public,anon,authenticated,service_role;grant select on public.moderation_marks to service_role;
insert into public.moderation_marks(kind,id,retenida) select target_type,target_id,true from public.moderation_holds where active and target_type in('project','job','offer','professional','review');
insert into public.moderation_marks(kind,id,hasta) select 'account',user_id,expires_at from public.moderation_restrictions;

create function public.moderation_marks_note() returns trigger language plpgsql security definer set search_path='' as $$
begin
 -- D1 has begun this one and will end it.
 if coalesce(current_setting('contratacr.marca_en_d1',true),'')='1' then return null;end if;
 if tg_table_name='moderation_holds' then
  if coalesce(new.target_type,old.target_type) not in('project','job','offer','professional','review') then return null;end if;
  if tg_op<>'DELETE' and new.active then insert into public.moderation_marks(kind,id,retenida) values(new.target_type,new.target_id,true) on conflict(kind,id) do update set retenida=true,at=now();
  else delete from public.moderation_marks where kind=coalesce(new.target_type,old.target_type) and id=coalesce(new.target_id,old.target_id);end if;
 elsif tg_op<>'DELETE' then insert into public.moderation_marks(kind,id,hasta) values('account',new.user_id,new.expires_at) on conflict(kind,id) do update set hasta=excluded.hasta,at=now();
 -- The cleaning of the ones that ended long ago does not stop because of a mark that no longer counts.
 elsif old.expires_at>now() or not exists(select 1 from public.datos_tablas where tabla='moderation_marks' and cerrada) then delete from public.moderation_marks where kind='account' and id=old.user_id;end if;
 return null;
end $$;
revoke all on function public.moderation_marks_note() from public,anon,authenticated,service_role;
create trigger moderation_marks_note after insert or update or delete on public.moderation_holds for each row execute function public.moderation_marks_note();
create trigger moderation_marks_note after insert or update or delete on public.moderation_restrictions for each row execute function public.moderation_marks_note();

-- `p_state`: how the publication is in D1, only when D1 has it: here its row is behind and nobody may write it. Without it, moderate_content as always.
-- `p_action` 'publication_state': a change of status by the team (admin_publication_state), {status, nuevo}.
create function public.moderate_content_once(p_action_id uuid,p_kind text,p_id uuid,p_action text,p_reason text,p_report uuid default null,p_days integer default 7,p_state jsonb default null)
returns jsonb language plpgsql security definer set search_path=public as $$
declare a moderation_actions%rowtype;h moderation_holds%rowtype;r jsonb;owner uuid;alli boolean;
begin
 if not public.admin_can_moderate() then raise insufficient_privilege;end if;
 if p_action_id is null or p_kind is null or p_id is null or p_action is null then raise invalid_parameter_value;end if;
 perform pg_advisory_xact_lock(hashtextextended('moderation:'||p_kind||':'||p_id,0));
 select * into a from moderation_actions where id=p_action_id;
 if found then
  if a.target_type<>p_kind or a.target_id<>p_id or a.action<>p_action then raise invalid_parameter_value;end if;
 else
  alli:=exists(select 1 from datos_tablas where cerrada and tabla=case p_kind when 'project' then 'projects' when 'job' then 'job_posts' when 'offer' then 'professional_offers' when 'review' then 'reviews' end);
  if alli<>(p_state is not null) then raise exception 'This is saved in another place now' using errcode='PT503';end if;
  perform set_config('contratacr.marca_en_d1','1',true);
  if not alli then
   if p_action not in('hide','restore','restrict','unrestrict') then raise invalid_parameter_value;end if;
   r:=public.moderate_content(p_kind,p_id,p_action,p_reason,p_report,p_days);
   update moderation_actions set id=p_action_id where id=(r->>'auditId')::uuid;
  else
   if p_reason is null or char_length(btrim(p_reason)) not between 5 and 1000 or p_action not in('hide','restore','publication_state') or jsonb_typeof(p_state)<>'object' then raise invalid_parameter_value;end if;
   if p_report is not null and not exists(select 1 from reports where id=p_report and target_type=p_kind and target_id=p_id) then raise invalid_parameter_value;end if;
   select * into h from moderation_holds where target_type=p_kind and target_id=p_id for update;
   if p_action='publication_state' then
    if p_kind='job' and coalesce(p_state->>'nuevo','') not in('draft','published','paused','closed','pending_review') or p_kind='offer' and coalesce(p_state->>'nuevo','') not in('draft','published','paused','expired','sold_out') or p_kind in('project','review') then raise invalid_parameter_value;end if;
    if coalesce(h.active,false) then raise insufficient_privilege;end if;
   elsif p_action='hide' then
    if (p_kind='project' and p_state->>'allow_direct_contact' is null) or (p_kind='review' and p_state->>'moderation_status' is null) or (p_kind not in('project','review') and p_state->>'status' is null) then raise invalid_parameter_value;end if;
    if p_kind in('project','review') then owner:=(p_state->>'client_id')::uuid;else select profile_id into owner from professionals where id=coalesce(p_state->>'employer_id',p_state->>'professional_id')::uuid;end if;
    -- Already taken down here and not there: what it had before is not lost.
    if not coalesce(h.active,false) then
     insert into moderation_holds(target_type,target_id,owner_id,previous_state,reason,active)
     values(p_kind,p_id,owner,jsonb_build_object('status',p_state->'status','allow_direct_contact',p_state->'allow_direct_contact','moderation_status',p_state->'moderation_status','is_banned',null),btrim(p_reason),true)
     on conflict(target_type,target_id) do update set previous_state=excluded.previous_state,reason=excluded.reason,active=true,created_at=now();
    end if;
   else
    if not coalesce(h.active,false) then
     -- A review that was hidden before there were holds, as moderate_content.
     if p_kind='review' and p_state->>'moderation_status'='hidden' then
      insert into moderation_holds(target_type,target_id,owner_id,previous_state,reason,active) values(p_kind,p_id,(p_state->>'client_id')::uuid,'{"moderation_status":"published"}',btrim(p_reason),false)
      on conflict(target_type,target_id) do update set previous_state=excluded.previous_state;
     else raise exception 'No hay retiro activo que restaurar';end if;
    end if;
    update moderation_holds set active=false where target_type=p_kind and target_id=p_id;
   end if;
   insert into moderation_actions(id,actor_id,report_id,target_type,target_id,action,reason,before_data,after_data)
   values(p_action_id,auth.uid(),p_report,p_kind,p_id,p_action,btrim(p_reason),case when p_action='publication_state' then jsonb_build_object('status',p_state->'status') else jsonb_build_object('status',p_state->'status','is_banned',null) end,
    case when p_action='publication_state' then jsonb_build_object('status',p_state->'nuevo') else jsonb_build_object('action',p_action,'days',null) end);
  end if;
  perform set_config('contratacr.marca_en_d1','',true);
 end if;
 return jsonb_build_object('ok',true,'auditId',p_action_id,'hasta',case when p_kind='account' then (select expires_at from moderation_restrictions where user_id=p_id) end,
  'previo',(select previous_state from moderation_holds where target_type=p_kind and target_id=p_id)
   -- The row of a review also says who, when and why: of the line of history, the same if asked again.
   ||case when p_kind='review' then (select jsonb_build_object('moderation_reason',reason,'moderated_at',created_at,'moderated_by',actor_id) from moderation_actions where id=p_action_id) else '{}'::jsonb end);
end $$;
revoke all on function public.moderate_content_once(uuid,text,uuid,text,text,uuid,integer,jsonb) from public,anon,service_role;
grant execute on function public.moderate_content_once(uuid,text,uuid,text,text,uuid,integer,jsonb) to authenticated;

create function public.moderation_begin(p_kind text,p_id uuid,p_que text,p_action_id uuid) returns jsonb language plpgsql stable security definer set search_path='' as $$
begin
 -- Its area came back with this one halfway, which is not done: what it hid stays hidden, and nothing is decided over it.
 if exists(select 1 from public.moderation_marks where kind=p_kind and id=p_id and accion is not null) then raise exception 'Another decision about this is halfway' using errcode='PT409';end if;
 return '{"base":true}';
end $$;
create function public.moderation_finish(p_kind text,p_id uuid,p_action_id uuid,p_ok boolean,p_hasta timestamptz default null,p_estado jsonb default null,p_actor uuid default null) returns jsonb language plpgsql stable set search_path='' as $$
begin raise exception 'This is saved in another place now' using errcode='PT503';end $$;

-- The marks against the decisions: how many are different. 0 before going, and after, with nothing halfway and the mirror up to date.
create function public.moderation_marks_different() returns integer language sql stable security definer set search_path='' as $$
 with good as(select target_type kind,target_id id,true retenida,null::timestamptz hasta from public.moderation_holds where active and target_type in('project','job','offer','professional','review')
  union all select 'account',user_id,false,expires_at from public.moderation_restrictions where expires_at>now())
 select count(*)::integer from good g full join (select * from public.moderation_marks where hasta is null or hasta>now()) m on m.kind=g.kind and m.id=g.id
 where g.id is null or m.id is null or g.retenida<>m.retenida or g.hasta is distinct from m.hasta or m.accion is not null $$;
revoke all on function public.moderation_begin(text,uuid,text,uuid),public.moderation_finish(text,uuid,uuid,boolean,timestamptz,jsonb,uuid),public.moderation_marks_different() from public,anon,authenticated;
grant execute on function public.moderation_begin(text,uuid,text,uuid),public.moderation_finish(text,uuid,uuid,boolean,timestamptz,jsonb,uuid),public.moderation_marks_different() to service_role;

-- The notices of others about what this account published or answered, what others saved of it, and its number in the history, as finalize_account_deletion. Again, it does nothing.
create function public.account_deletion_refs(p_user uuid) returns void language plpgsql security definer set search_path='' set statement_timeout='120s' as $$
declare pros uuid[];jobs uuid[];offers uuid[];projects uuid[];ids uuid[];
begin
 select coalesce(array_agg(id),'{}') into pros from public.professionals where profile_id=p_user;select coalesce(array_agg(id),'{}') into projects from public.projects where client_id=p_user;
 select coalesce(array_agg(id),'{}') into jobs from public.job_posts where employer_id=any(pros) or employer_profile_id in(select id from public.employer_profiles where profile_id=p_user);
 select coalesce(array_agg(id),'{}') into offers from public.professional_offers where professional_id=any(pros);
 ids:=jobs||offers||projects||array(select id from public.proposals where professional_id=any(pros) or project_id=any(projects))||array(select id from public.job_applications where applicant_id=p_user or job_id=any(jobs))
  ||array(select id from public.whatsapp_contact_followups where client_id=p_user or professional_id=any(pros));
 if ids='{}' then return;end if;
 -- Its own trigger does not write a new line with what is being erased.
 perform set_config('app.account_deletion_user_id',p_user::text,true);
 delete from public.notifications n where exists(select 1 from unnest(ids) x where n.data::text like '%'||x::text||'%');
 delete from public.saved_items s where (s.item_type='job' and s.item_id=any(jobs)) or (s.item_type='offer' and s.item_id=any(offers));
 update public.user_action_audit a set entity_id=null where a.entity_id=any(ids::text[]) and (a.actor_user_id=p_user or a.entity_owner_user_id=p_user);
end $$;
revoke all on function public.account_deletion_refs(uuid) from public,anon,authenticated;grant execute on function public.account_deletion_refs(uuid) to service_role;

-- The decision of the team about a photo of a review (940) when the reviews are saved in D1. `review_photo_decide` is a function of D1: the one here says that they are in Supabase.
-- `review_photo_note`: the line of history of one taken there, with the session of whoever decided, once by its number.
create function public.review_photo_decide(p_actor uuid,p_id uuid,p_decision text,p_expected text,p_reason text default null) returns jsonb language sql stable set search_path='' as $$ select '{"base":true}'::jsonb $$;
create function public.review_photo_note(p_action_id uuid,p_review uuid,p_photo uuid,p_decision text,p_before text,p_after text,p_reason text default null) returns void language plpgsql security definer set search_path='' as $$
declare why text:=nullif(btrim(coalesce(p_reason,'')),'');
begin
 if not public.admin_can_moderate() then raise insufficient_privilege;end if;
 if p_action_id is null or p_review is null or p_photo is null or p_decision is null or p_decision not in('approve','reject','hide','restore') or(p_decision<>'approve' and coalesce(length(why),0) not between 5 and 1000) then raise invalid_parameter_value;end if;
 insert into public.moderation_actions(id,actor_id,target_type,target_id,action,reason,before_data,after_data)
  values(p_action_id,auth.uid(),'review',p_review,'photo_'||p_decision,coalesce(why,'Foto aprobada'),jsonb_build_object('photo',p_photo,'status',p_before),jsonb_build_object('photo',p_photo,'status',p_after))
  on conflict(id) do nothing;
end $$;
revoke all on function public.review_photo_decide(uuid,uuid,text,text,text) from public,anon,authenticated;grant execute on function public.review_photo_decide(uuid,uuid,text,text,text) to service_role;
revoke all on function public.review_photo_note(uuid,uuid,uuid,text,text,text,text) from public,anon,service_role;grant execute on function public.review_photo_note(uuid,uuid,uuid,text,text,text,text) to authenticated;

insert into public.datos_tablas(tabla,area) values('moderation_marks','moderacion');
-- The reviews of professionals, their photos and «Útil» votes (src/lib/datos/resenas_pro). The total on the profile and what tells the copies go on with what the mirror brings; the history, moderation and
-- the guard of its fields are decided by whoever saves. The old queues of votes and reviews (838, 905) have to be off and empty before: here they would find these tables closed.
insert into public.datos_tablas(tabla,area,siguen) values('reviews','resenas_pro','{update_professional_rating,prof_sync_note_child,area_sync_note_view}'),('review_photos','resenas_pro','{}'),('review_helpful_votes','resenas_pro','{area_sync_note_view}');
-- The reactions on reviews (src/lib/datos/reacciones): what tells the copies goes on with what the mirror brings. Their old queue (838, 905) has to be off and empty before, as that of the votes.
insert into public.datos_tablas(tabla,area,siguen) values('review_reactions','reacciones','{area_sync_note,area_sync_note_row}');
-- The promotions: what tells the copies of the boards, of the profiles and of the contacts goes on with what the mirror brings.
insert into public.datos_tablas(tabla,area,siguen) values('professional_offers','promociones','{area_sync_note_view,prof_sync_note_child,contact_copy_mark}');
notify pgrst,'reload schema';
commit;
