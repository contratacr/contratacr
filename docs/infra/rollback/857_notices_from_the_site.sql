-- Undo 857 (docs/infra/avisos-del-sitio.md). First `live` false in both groups, wait until notice_dues is empty, and NOTICES_FROM_SITE removed and deployed:
-- what is still to be told would be lost, so it refuses while there is any. Before that of 847.
begin;
set local lock_timeout='5s';
lock table public.notice_dues in access exclusive mode;
do $$ begin
 if exists(select 1 from public.notice_sites where live) or exists(select 1 from public.notice_dues) then raise exception 'There are notices still to be told';end if;
end $$;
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

create or replace function public.notify_admin_attention(event_key text, heading text, destination text)
returns void language plpgsql security definer set search_path='' as $$
begin
 insert into public.notifications(user_id,type,title,message,data)
 select p.id,'admin_attention',heading,'Hay un elemento nuevo por atender en el panel administrativo.',
 jsonb_build_object('link',destination,'admin_attention',true,'admin_event_key',event_key)
 from public.profiles p where p.role='admin' and not coalesce(p.is_disabled,false)
 on conflict (user_id,(data->>'admin_event_key')) where type='admin_attention' do nothing;
end $$;

create or replace function public.cron_pending(p_areas text[] default '{}',p_professionals boolean default false,p_directory boolean default false,p_queues text[] default '{}') returns jsonb
language plpgsql set search_path=public,pg_temp as $$
declare res jsonb:='{}';work boolean;soon timestamptz:=clock_timestamp()+interval '10 seconds';
begin
 if p_areas is null or p_professionals is null or p_directory is null or p_queues is null or not p_queues<@array['push','email','meta'] then raise exception 'Invalid cron request' using errcode='22023';end if;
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
 return res;
end $$;
drop function if exists public.notice_dues_take(uuid,integer);
drop function if exists public.notices_from_site(text);
drop table if exists public.notice_dues,public.notice_sites;
notify pgrst,'reload schema';
commit;
