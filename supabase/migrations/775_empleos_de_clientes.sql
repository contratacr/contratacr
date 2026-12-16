-- EMPLEOS PUBLICADOS POR CLIENTES (con revision de un administrador).
--
-- Hasta hoy un empleo solo lo podia publicar una cuenta profesional
-- (job_posts.employer_id -> professionals). Pero personas con cuenta de CLIENTE
-- publicaban empleos como «solicitudes». Esta migracion les da un perfil de
-- empleador MINIMO, aparte de `professionals`: asi no aparecen en el directorio,
-- la busqueda, el sitemap, los conteos ni la verificacion de profesionales.
--
-- Estructura elegida: tabla `employer_profiles` (1 por cuenta) y una columna
-- alternativa `job_posts.employer_profile_id`, con un check que exige que
-- exista EXACTAMENTE una de las dos (employer_id o employer_profile_id). Las
-- filas de profesionales no cambian: siguen con employer_id y todo lo que ya
-- las lee sigue funcionando.
--
-- Moderacion: lo publicado por un cliente nace en `pending_review`; no sale en
-- publico ni avisa a profesionales hasta que un administrador lo apruebe
-- (approved_at). El cliente no puede publicarse a si mismo, ni por la API ni
-- hablando directo con la base: lo impide el disparador de abajo.

-- 1. Perfil de empleador de un cliente --------------------------------------
create table if not exists public.employer_profiles (
  id uuid primary key default gen_random_uuid(),
  profile_id uuid not null unique references public.profiles(id) on delete cascade,
  display_name text not null check (char_length(btrim(display_name)) between 2 and 120),
  whatsapp text check (whatsapp is null or char_length(whatsapp) <= 20),
  provincia_id text,
  canton_id text,
  location_label text check (location_label is null or char_length(location_label) <= 200),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

alter table public.employer_profiles enable row level security;

-- El WhatsApp es privado: ninguna columna de contacto se lee desde el cliente
-- de la base. El dueño lo recupera con my_employer_profile() (abajo) y el
-- publico solo ve el nombre y el lugar de quien tiene un empleo publicado.
revoke all on public.employer_profiles from public, anon, authenticated;
grant select (id, profile_id, display_name, provincia_id, canton_id, location_label, created_at, updated_at) on public.employer_profiles to anon, authenticated;
grant insert (profile_id, display_name, whatsapp, provincia_id, canton_id, location_label) on public.employer_profiles to authenticated;
grant update (display_name, whatsapp, provincia_id, canton_id, location_label, updated_at) on public.employer_profiles to authenticated;
grant all on public.employer_profiles to service_role;

-- Auxiliares para las politicas: se leen con permisos del dueño de la funcion para
-- que employer_profiles y job_posts no se evaluen una a la otra sin fin.
create or replace function public.is_my_employer_profile(p_id uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.employer_profiles e where e.id = p_id and e.profile_id = auth.uid());
$$;
create or replace function public.employer_profile_has_published_job(p_id uuid) returns boolean
language plpgsql stable security definer set search_path = public as $$
begin
  return exists (select 1 from public.job_posts j where j.employer_profile_id = p_id and j.status = 'published');
end;
$$;
revoke all on function public.is_my_employer_profile(uuid), public.employer_profile_has_published_job(uuid) from public;
grant execute on function public.is_my_employer_profile(uuid), public.employer_profile_has_published_job(uuid) to anon, authenticated, service_role;

drop policy if exists "Employer profile: owner reads" on public.employer_profiles;
create policy "Employer profile: owner reads" on public.employer_profiles for select to authenticated using (profile_id = auth.uid());
drop policy if exists "Employer profile: owner inserts" on public.employer_profiles;
create policy "Employer profile: owner inserts" on public.employer_profiles for insert to authenticated with check (profile_id = auth.uid());
drop policy if exists "Employer profile: owner updates" on public.employer_profiles;
create policy "Employer profile: owner updates" on public.employer_profiles for update to authenticated using (profile_id = auth.uid()) with check (profile_id = auth.uid());

create or replace function public.my_employer_profile()
returns table (id uuid, display_name text, whatsapp text, provincia_id text, canton_id text, location_label text)
language sql stable security definer set search_path = public as $$
  select e.id, e.display_name, e.whatsapp, e.provincia_id, e.canton_id, e.location_label
  from public.employer_profiles e where e.profile_id = auth.uid();
$$;
revoke all on function public.my_employer_profile() from public, anon;
grant execute on function public.my_employer_profile() to authenticated;

drop trigger if exists touch_employer_profiles_updated_at on public.employer_profiles;
create trigger touch_employer_profiles_updated_at before update on public.employer_profiles
  for each row execute function public.touch_job_marketplace_updated_at();

-- 2. job_posts: empleador alterno + estado de revision -----------------------
alter table public.job_posts alter column employer_id drop not null;
alter table public.job_posts add column if not exists employer_profile_id uuid references public.employer_profiles(id) on delete cascade;
alter table public.job_posts add column if not exists approved_at timestamptz;
alter table public.job_posts add column if not exists approved_by uuid references public.profiles(id) on delete set null;
alter table public.job_posts add column if not exists review_note text check (review_note is null or char_length(review_note) <= 1000);

alter table public.job_posts drop constraint if exists job_posts_one_employer;
alter table public.job_posts add constraint job_posts_one_employer check ((employer_id is null) <> (employer_profile_id is null));

alter table public.job_posts drop constraint if exists job_posts_status_check;
alter table public.job_posts add constraint job_posts_status_check check (status in ('draft','published','paused','closed','pending_review'));

create index if not exists job_posts_employer_profile_index on public.job_posts (employer_profile_id, created_at desc) where employer_profile_id is not null;
create index if not exists job_posts_pending_review_index on public.job_posts (created_at) where status = 'pending_review';

-- (necesita la columna de arriba)
drop policy if exists "Employer profile: public name of published jobs" on public.employer_profiles;
create policy "Employer profile: public name of published jobs" on public.employer_profiles for select to anon, authenticated
  using (public.employer_profile_has_published_job(id));
-- 3. RLS del empleador cliente: solo ve y edita lo suyo ----------------------
drop policy if exists "Employer profile owners read their jobs" on public.job_posts;
create policy "Employer profile owners read their jobs" on public.job_posts for select
  using (public.is_my_employer_profile(employer_profile_id));
drop policy if exists "Employer profile owners create their jobs" on public.job_posts;
create policy "Employer profile owners create their jobs" on public.job_posts for insert
  with check (status in ('draft','pending_review') and public.is_my_employer_profile(employer_profile_id));
drop policy if exists "Employer profile owners update their jobs" on public.job_posts;
create policy "Employer profile owners update their jobs" on public.job_posts for update
  using (public.is_my_employer_profile(employer_profile_id))
  with check (public.is_my_employer_profile(employer_profile_id));
drop policy if exists "Employer profile owners delete their jobs" on public.job_posts;
create policy "Employer profile owners delete their jobs" on public.job_posts for delete
  using (status <> 'published' and public.is_my_employer_profile(employer_profile_id));

-- El cliente NUNCA se publica solo. Quien escribe con llave de servicio (la
-- aprobacion del administrador) no tiene auth.uid() y queda fuera de la regla.
create or replace function public.enforce_client_job_review()
returns trigger language plpgsql set search_path = public as $$
declare cambio boolean;
begin
  -- Sin sesion (llave de servicio) o un administrador con permiso de moderacion: aprueban.
  if new.employer_profile_id is null or auth.uid() is null or public.admin_can_moderate() then return new; end if;
  if tg_op = 'INSERT' then
    if new.status not in ('draft','pending_review') then
      raise exception 'Un empleo nuevo de un cliente debe pasar por revision.' using errcode = '42501';
    end if;
    new.approved_at := null; new.approved_by := null; new.review_note := null;
    return new;
  end if;
  new.approved_at := old.approved_at; new.approved_by := old.approved_by; new.review_note := old.review_note;
  new.employer_profile_id := old.employer_profile_id;
  -- Cualquier cambio de contenido (todo menos el estado) borra la aprobacion: lo editado se revisa
  -- de nuevo, sin importar en que estado se edite ni en que orden se pause y se publique.
  cambio := (to_jsonb(new) - 'status' - 'updated_at' - 'approved_at' - 'approved_by' - 'review_note')
    is distinct from (to_jsonb(old) - 'status' - 'updated_at' - 'approved_at' - 'approved_by' - 'review_note');
  if cambio then
    new.approved_at := null; new.approved_by := null;
    if new.status = 'published' then new.status := 'pending_review'; end if;
  elsif new.status = 'published' and (old.approved_at is null or old.status = 'pending_review') then
    raise exception 'Este empleo debe ser aprobado antes de publicarse.' using errcode = '42501';
  end if;
  return new;
end;
$$;
drop trigger if exists enforce_client_job_review on public.job_posts;
create trigger enforce_client_job_review before insert or update on public.job_posts for each row execute function public.enforce_client_job_review();

-- 4. Postulaciones: el empleador cliente las ve igual que un profesional -----
drop policy if exists "Applicants view their applications" on public.job_applications;
create policy "Applicants view their applications" on public.job_applications for select
  using (
    applicant_id = auth.uid()
    or exists (
      select 1 from public.job_posts j
      left join public.professionals p on p.id = j.employer_id
      where j.id = job_id and (p.profile_id = auth.uid() or public.is_my_employer_profile(j.employer_profile_id))
    )
  );

-- 5. Avisos de postulacion: tambien al empleador cliente ---------------------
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

-- 6. Moderacion: las sanciones tambien alcanzan al empleador cliente --------
create or replace function public.enforce_moderation_write() returns trigger language plpgsql security definer set search_path=public as $$
declare actor uuid; pro uuid; kind text; held boolean;
begin
  if current_setting('contratacr.moderation_action',true)='yes' and public.admin_can_moderate() then return new; end if;
  if tg_table_name='professionals' and tg_op='UPDATE' then
   if exists(
    select 1 from moderation_photo_holds h where h.professional_id=new.id and h.active and h.url=any(coalesce(new.portfolio_urls,'{}'))
   ) then raise exception 'Una imagen fue retirada por moderación; solicita revisión en soporte.' using errcode='42501'; end if;
  end if;
  if tg_table_name='direct_messages' then actor:=new.sender_id;
  elsif tg_table_name='projects' then actor:=new.client_id; kind:='project';
  elsif tg_table_name='job_posts' then pro:=new.employer_id; kind:='job';
  elsif tg_table_name='professional_offers' then pro:=new.professional_id; kind:='offer';
  elsif tg_table_name='reviews' then actor:=new.client_id; kind:='review';
  elsif tg_table_name='professionals' then actor:=new.profile_id; kind:='professional';
  end if;
  if pro is not null then select profile_id into actor from professionals where id=pro; end if;
  if tg_table_name='job_posts' then
    if new.employer_profile_id is not null then select profile_id into actor from employer_profiles where id=new.employer_profile_id; end if;
  end if;
  if exists(select 1 from moderation_restrictions where user_id=actor and expires_at>now()) then
    raise exception 'Cuenta restringida temporalmente; consulta soporte.' using errcode='42501';
  end if;
  if tg_op='UPDATE' and kind is not null then
    select exists(select 1 from moderation_holds where target_type=kind and target_id=new.id and active) into held;
    if held then raise exception 'Contenido retirado por moderación; solicita revisión en soporte.' using errcode='42501'; end if;
  end if;
  return new;
end;
$$;

-- 7. El administrador aprueba o rechaza desde el panel de empleos -------------
-- Misma funcion de 261 (estado + auditoria) con `pending_review` permitido y,
-- al publicar un empleo de cliente, la marca de aprobacion que le permite
-- pausarse y volver a publicarse sin pasar otra vez por revision.
create or replace function public.admin_publication_state(p_kind text,p_id uuid,p_status text,p_reason text) returns void
language plpgsql security definer set search_path=public as $$
declare tbl text; old_status text;
begin
 if not public.admin_can_moderate() then raise insufficient_privilege; end if;
 if p_kind not in ('job','offer') or p_reason is null or char_length(btrim(p_reason)) not between 5 and 1000 then raise invalid_parameter_value; end if;
 if p_kind='job' and p_status not in ('draft','published','paused','closed','pending_review') or p_kind='offer' and p_status not in ('draft','published','paused','expired','sold_out') then raise invalid_parameter_value; end if;
 tbl:=case when p_kind='job' then 'job_posts' else 'professional_offers' end;
 execute format('select status from public.%I where id=$1 for update',tbl) into old_status using p_id;
 if old_status is null or public.content_is_held(p_kind,p_id) then raise insufficient_privilege; end if;
 perform set_config('contratacr.moderation_action','yes',true);
 execute format('update public.%I set status=$1,updated_at=now() where id=$2',tbl) using p_status,p_id;
 if p_kind='job' and p_status='published' then
  update public.job_posts set approved_at=coalesce(approved_at,now()),approved_by=coalesce(approved_by,auth.uid()),review_note=null where id=p_id and employer_profile_id is not null;
 end if;
 insert into moderation_actions(actor_id,target_type,target_id,action,reason,before_data,after_data) values(auth.uid(),p_kind,p_id,'publication_state',btrim(p_reason),jsonb_build_object('status',old_status),jsonb_build_object('status',p_status));
end;
$$;
revoke all on function public.admin_publication_state(text,uuid,text,text) from public,anon;
grant execute on function public.admin_publication_state(text,uuid,text,text) to authenticated;

notify pgrst, 'reload schema';
