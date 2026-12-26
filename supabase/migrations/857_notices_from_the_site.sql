-- 857 (2026-12-26): the notices that triggers give are given by the site instead (docs/infra/avisos-del-sitio.md). Needs 775, 257 and 847.
--  notice_sites: who gives each group of notices. `live` false, as it starts: the database, exactly as before. True: the trigger only writes down, in the
--   transaction of what happened, that somebody has to be told, and the site tells it through its one door. Each fact takes one of the two ways, never both:
--   whoever changes `live` changes only what happens from then on, and at once.
--  notice_dues: what is still to be told, one row for each person, until it is told. Private, only for the service; it leaves with the account of whoever
--   gets it or whom it is about. The number of the row is the number of the notice, so telling it twice leaves one.
--  notice_dues_take: takes what is due, one at a time; what was not finished comes back later.
-- Groups: `postulaciones` (775: received, sent, withdrawn, another state) and `equipo` (257: something for the team). The notice of a message stays with its
-- message: its row is of the whole conversation (806). No notice, trigger or row of today changes. Undo: docs/infra/rollback/857_notices_from_the_site.sql.
begin;
set local lock_timeout='5s';

create table public.notice_sites(grp text primary key,live boolean not null default false);
insert into public.notice_sites(grp) values('postulaciones'),('equipo');
create table public.notice_dues(id uuid primary key default gen_random_uuid(),user_id uuid not null references public.profiles(id) on delete cascade,about uuid references public.profiles(id) on delete cascade,
 ref uuid,kind text not null,data jsonb not null,created_at timestamptz not null default now(),next_at timestamptz not null default now()+interval '20 seconds',taken_until timestamptz not null default '-infinity',tries integer not null default 0);
create index notice_dues_next on public.notice_dues(next_at);create index notice_dues_ref on public.notice_dues(ref);create index notice_dues_user on public.notice_dues(user_id);create index notice_dues_about on public.notice_dues(about);
alter table public.notice_sites enable row level security;alter table public.notice_dues enable row level security;
revoke all on public.notice_sites,public.notice_dues from public,anon,authenticated,service_role;
grant select on public.notice_sites to service_role;grant select,delete on public.notice_dues to service_role;

create function public.notices_from_site(p_group text) returns boolean language sql stable security definer set search_path=public,pg_temp as $$
 select coalesce((select live from public.notice_sites where grp=p_group),false);
$$;
-- `p_ref`: those of one fact, now. Without it, what is due.
create function public.notice_dues_take(p_ref uuid default null,p_limit integer default 50) returns jsonb language plpgsql security definer set search_path=public,pg_temp as $$
declare res jsonb;at timestamptz:=clock_timestamp();
begin
 with mine as(select d.id from public.notice_dues d where (case when p_ref is null then d.next_at<=at else d.ref=p_ref end) and d.taken_until<=at order by d.created_at,d.id limit least(greatest(p_limit,1),100) for update skip locked),
 took as(update public.notice_dues d set tries=d.tries+1,taken_until=at+interval '30 seconds',next_at=at+interval '1 minute'*least(30,(2^least(d.tries,5))::integer) from mine where d.id=mine.id returning d.*)
 select coalesce(jsonb_agg(jsonb_build_object('id',t.id,'user_id',t.user_id,'about',t.about,'kind',t.kind,'data',t.data) order by t.created_at,t.id),'[]') into res from took t;
 return res;
end $$;
revoke all on function public.notices_from_site(text),public.notice_dues_take(uuid,integer) from public,anon,authenticated;
grant execute on function public.notice_dues_take(uuid,integer) to service_role;

-- As in 775, with the first question.
create or replace function public.notify_job_application_received()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_job_title text;
  v_employer uuid;
  v_cliente boolean;
  v_name text;
begin
  select j.title, coalesce(p.profile_id, e.profile_id), (e.id is not null) into v_job_title, v_employer, v_cliente
  from public.job_posts j
  left join public.professionals p on p.id = j.employer_id
  left join public.employer_profiles e on e.id = j.employer_profile_id
  where j.id = new.job_id;
  select nullif(btrim(full_name), '') into v_name from public.profiles where id = new.applicant_id;

  if public.notices_from_site('postulaciones') then
    insert into public.notice_dues(user_id,about,ref,kind,data)
    select x.who,nullif(new.applicant_id,x.who),new.id,x.kind,jsonb_build_object('job_id',new.job_id,'application_id',new.id,'title',v_job_title,'client',coalesce(v_cliente,false),'name',v_name,'status',new.status,'conversation_id',new.conversation_id)
    from (values (nullif(v_employer,new.applicant_id),'postulacion-recibida'),(new.applicant_id,'postulacion-enviada')) x(who,kind) where x.who is not null;
    return new;
  end if;
  if v_employer is not null and v_employer <> new.applicant_id then
    insert into public.notifications (user_id, type, title, message, data)
    values (
      v_employer,
      'job_application',
      'Nueva postulación',
      coalesce(v_name, 'Una persona') || ' se postuló a ' || coalesce(v_job_title, 'su empleo') || '.',
      jsonb_build_object(
        'link', (case when coalesce(v_cliente, false) then '/es/empleos/mis-empleos?job=' else '/es/dashboard/profesional?mode=offer&tab=jobs&job=' end) || new.job_id::text || '&postulante=' || new.id::text,
        'job_id', new.job_id,
        'application_id', new.id,
        'conversation_id', new.conversation_id,
        'sender_profile_id', new.applicant_id
      )
    );
  end if;

  insert into public.notifications (user_id, type, title, message, data)
  values (
    new.applicant_id,
    'job_application_status',
    'Postulación enviada',
    'Su postulación a ' || coalesce(v_job_title, 'este empleo') || ' fue enviada. Le avisaremos cuando cambie de estado.',
    jsonb_build_object(
      'link', '/es/empleos/' || new.job_id::text || '/postular',
      'job_id', new.job_id,
      'application_id', new.id,
      'status', new.status
    )
  );
  return new;
end;
$$;

create or replace function public.notify_job_application_status()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_job_title text;
  v_employer uuid;
  v_cliente boolean;
  v_name text;
  v_label text;
begin
  if new.status is not distinct from old.status then
    return new;
  end if;
  select j.title, coalesce(p.profile_id, e.profile_id), (e.id is not null) into v_job_title, v_employer, v_cliente
  from public.job_posts j
  left join public.professionals p on p.id = j.employer_id
  left join public.employer_profiles e on e.id = j.employer_profile_id
  where j.id = new.job_id;

  if public.notices_from_site('postulaciones') then
    if new.status = 'withdrawn' then select nullif(btrim(full_name), '') into v_name from public.profiles where id = new.applicant_id; end if;
    insert into public.notice_dues(user_id,about,ref,kind,data)
    select x.who,nullif(new.applicant_id,x.who),new.id,x.kind,jsonb_build_object('job_id',new.job_id,'application_id',new.id,'title',v_job_title,'client',coalesce(v_cliente,false),'name',v_name,'status',new.status,'conversation_id',new.conversation_id)
    from (select case when new.status = 'withdrawn' then v_employer else new.applicant_id end who,case when new.status = 'withdrawn' then 'postulacion-retirada' else 'postulacion-estado' end kind) x where x.who is not null;
    return new;
  end if;
  -- Retirarse se le avisa al empleador, no a quien se retiró.
  if new.status = 'withdrawn' then
    if v_employer is null then return new; end if;
    select nullif(btrim(full_name), '') into v_name from public.profiles where id = new.applicant_id;
    insert into public.notifications (user_id, type, title, message, data)
    values (
      v_employer,
      'job_application_status',
      'Postulación retirada',
      coalesce(v_name, 'Una persona') || ' retiró su postulación a ' || coalesce(v_job_title, 'su empleo') || '.',
      jsonb_build_object(
        'link', (case when coalesce(v_cliente, false) then '/es/empleos/mis-empleos?job=' else '/es/dashboard/profesional?mode=offer&tab=jobs&job=' end) || new.job_id::text || '&postulante=' || new.id::text,
        'job_id', new.job_id,
        'application_id', new.id,
        'status', new.status,
        'sender_profile_id', new.applicant_id
      )
    );
    return new;
  end if;

  v_label := case new.status
    when 'submitted' then 'volvió a Recibida'
    when 'reviewing' then 'está en revisión'
    when 'shortlisted' then 'fue preseleccionada'
    when 'rejected' then 'fue descartada'
    when 'hired' then 'fue aceptada para el puesto'
    else 'fue actualizada'
  end;

  insert into public.notifications (user_id, type, title, message, data)
  values (
    new.applicant_id,
    'job_application_status',
    'Actualización de su postulación',
    'Su postulación a ' || coalesce(v_job_title, 'este empleo') || ' ' || v_label || '.',
    jsonb_build_object(
      'link', '/es/empleos/' || new.job_id::text || '/postular',
      'job_id', new.job_id,
      'application_id', new.id,
      'status', new.status
    )
  );
  return new;
end;
$$;

-- As in 257, with the first question.
create or replace function public.notify_admin_attention(event_key text, heading text, destination text)
returns void language plpgsql security definer set search_path='' as $$
begin
 if public.notices_from_site('equipo') then
  -- The same event for the same person is the same notice, as the index of 257 says.
  insert into public.notice_dues(id,user_id,kind,data) select md5(event_key||':'||p.id)::uuid,p.id,'equipo',jsonb_build_object('key',event_key,'title',heading,'link',destination)
  from public.profiles p where p.role='admin' and not coalesce(p.is_disabled,false)
   and not exists(select 1 from public.notifications n where n.user_id=p.id and n.type='admin_attention' and n.data->>'admin_event_key'=event_key) on conflict(id) do nothing;
  return;
 end if;
 insert into public.notifications(user_id,type,title,message,data)
 select p.id,'admin_attention',heading,'Hay un elemento nuevo por atender en el panel administrativo.',
 jsonb_build_object('link',destination,'admin_attention',true,'admin_event_key',event_key)
 from public.profiles p where p.role='admin' and not coalesce(p.is_disabled,false)
 on conflict (user_id,(data->>'admin_event_key')) where type='admin_attention' do nothing;
end $$;

-- As in 847, with one more queue.
create or replace function public.cron_pending(p_areas text[] default '{}',p_professionals boolean default false,p_directory boolean default false,p_queues text[] default '{}') returns jsonb
language plpgsql set search_path=public,pg_temp as $$
declare res jsonb:='{}';work boolean;soon timestamptz:=clock_timestamp()+interval '10 seconds';
begin
 if p_areas is null or p_professionals is null or p_directory is null or p_queues is null or not p_queues<@array['push','email','meta','notices'] then raise exception 'Invalid cron request' using errcode='22023';end if;
 if cardinality(p_areas)>0 then res:=res||jsonb_build_object('areas',public.area_sync_pending(p_areas));end if;
 -- As the first lines of prof_sync_changes and dir_sync_changes, which also say that somebody is still reading.
 if p_professionals then
  work:=not public.prof_sync_active() or exists(select 1 from public.prof_sync_log);
  if not work then update public.prof_sync_state set read_at=clock_timestamp() where read_at<clock_timestamp()-interval '10 minutes';end if;
  res:=res||jsonb_build_object('professionals',work);
 end if;
 if p_directory then
  work:=not public.dir_sync_active() or exists(select 1 from public.dir_sync_log);
  if not work then update public.dir_sync_state set read_at=clock_timestamp() where read_at<clock_timestamp()-interval '10 minutes';end if;
  res:=res||jsonb_build_object('directory',work);
 end if;
 -- claim_notification_push_outbox (201) and, with the queue in objects, what was left halfway four minutes ago (src/lib/push/cola.ts).
 if 'push'=any(p_queues) then res:=res||jsonb_build_object('push',exists(select 1 from public.notification_push_outbox o where o.status in('pending','processing')
  and(o.status='pending' and(o.available_at<=soon or o.created_at<soon-interval '6 hours') or o.status='processing' and o.locked_at<soon-interval '4 minutes')));end if;
 -- drainEmailDeliveries (src/lib/email/outbox.ts): what expired, what was left halfway and what is due. With `min` it reads the index of what waits; with `exists`, the whole table.
 if 'email'=any(p_queues) then res:=res||jsonb_build_object('email',coalesce((select least(min(e.available_at),min(e.expires_at)) from public.email_deliveries e where e.status in('queued','retry'))<=soon,false)
  or exists(select 1 from public.email_deliveries e where e.status='sending' and e.lease_until<soon));end if;
 -- expire_growth_conversion_payloads and claim_growth_conversions (237).
 if 'meta'=any(p_queues) then res:=res||jsonb_build_object('meta',exists(select 1 from public.growth_conversion_events g where g.status in('pending','sending')
  and(g.created_at<soon-interval '6 days' or g.status='pending' and g.next_attempt_at<=soon or g.status='sending' and g.locked_at<soon-interval '5 minutes'))
  or exists(select 1 from public.growth_conversion_events g where g.status='sent' and g.payload is not null and g.sent_at<soon-interval '1 day'));end if;
 -- notice_dues_take (857).
 if 'notices'=any(p_queues) then res:=res||jsonb_build_object('notices',exists(select 1 from public.notice_dues d where d.next_at<=soon));end if;
 return res;
end $$;
notify pgrst,'reload schema';
commit;
