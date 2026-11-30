-- POSTULARSE CON CV Y PREGUNTAS CORTAS (30-nov-2026).
--
-- Quien publica un empleo puede agregar hasta 3 preguntas cortas (sí/no,
-- opciones o texto corto). Quien se postula elige su CV de ContrataCR (o sube
-- un PDF/DOCX), una carta opcional, contesta y agrega una nota corta. La
-- postulación llega al panel del empleador («Postulantes») y como tarjeta en
-- Mensajes. Idempotente.
--
-- Privacidad: la postulación (CV, carta, respuestas, nota) solo la leen el
-- postulante y el dueño del empleo (políticas de lectura de 150, intactas).
-- Ninguna escritura directa desde el navegador: insertar y cambiar el estado
-- pasan por /api/jobs/applications con la llave de servicio, que valida cada
-- campo. Antes la política del empleador dejaba cambiar CUALQUIER columna.
-- Los archivos subidos van al bucket privado professional-cvs (263), bajo
-- <uid del postulante>/postulaciones/<id>/: la limpieza de cuentas (166) ya
-- recoge las rutas con el uid y con el id de la postulación.
begin;

-- ── 1. Preguntas del empleo ─────────────────────────────────────────────────
create or replace function public.valid_job_screening_questions(value jsonb) returns boolean
language plpgsql immutable set search_path = public as $$
declare q jsonb; o jsonb;
begin
  if value is null or jsonb_typeof(value) <> 'array' or jsonb_array_length(value) > 3 or octet_length(value::text) > 8000 then return false; end if;
  for q in select jsonb_array_elements(value) loop
    if jsonb_typeof(q) <> 'object' then return false; end if;
    if jsonb_typeof(q->'id') <> 'string' or length(q->>'id') not between 1 and 40 then return false; end if;
    if coalesce(q->>'tipo', '') not in ('si_no', 'opciones', 'texto') then return false; end if;
    if jsonb_typeof(q->'texto') <> 'string' or length(btrim(q->>'texto')) not between 3 and 200 then return false; end if;
    if jsonb_typeof(q->'obligatoria') <> 'boolean' then return false; end if;
    if q->>'tipo' = 'opciones' then
      if jsonb_typeof(q->'opciones') <> 'array' or jsonb_array_length(q->'opciones') not between 2 and 6 then return false; end if;
      for o in select jsonb_array_elements(q->'opciones') loop
        if jsonb_typeof(o) <> 'string' or length(btrim(o #>> '{}')) not between 1 and 80 then return false; end if;
      end loop;
    end if;
  end loop;
  return true;
end $$;

alter table public.job_posts add column if not exists screening_questions jsonb not null default '[]'::jsonb;
alter table public.job_posts drop constraint if exists job_posts_screening_questions_valid;
alter table public.job_posts add constraint job_posts_screening_questions_valid check (public.valid_job_screening_questions(screening_questions));
comment on column public.job_posts.screening_questions is 'Up to 3 short screening questions chosen by the employer: [{id, tipo: si_no|opciones|texto, texto, opciones?, obligatoria}].';

-- ── 2. La postulación: CV, carta, respuestas y nota ─────────────────────────
-- La carta de 150 era obligatoria (20 a 3000 letras). Ahora es opcional y
-- tiene su propio lugar; la nota corta es otra cosa.
alter table public.job_applications alter column cover_letter drop not null;
do $$declare r record;
begin
  for r in select conname from pg_constraint
    where conrelid = 'public.job_applications'::regclass and contype = 'c'
      and pg_get_constraintdef(oid) ilike '%cover_letter%'
  loop
    execute format('alter table public.job_applications drop constraint %I', r.conname);
  end loop;
end $$;
alter table public.job_applications add constraint job_applications_cover_letter_len check (cover_letter is null or char_length(cover_letter) <= 3000);

alter table public.job_applications
  add column if not exists note text,
  add column if not exists answers jsonb not null default '[]'::jsonb,
  add column if not exists cv_source text,
  add column if not exists cv_document_id uuid,
  add column if not exists cv_snapshot jsonb,
  add column if not exists cv_file_path text,
  add column if not exists cv_file_mime text,
  add column if not exists letter_source text not null default 'none',
  add column if not exists letter_document_id uuid,
  add column if not exists letter_snapshot jsonb,
  add column if not exists letter_file_path text,
  add column if not exists letter_file_mime text,
  add column if not exists conversation_id uuid references public.direct_conversations(id) on delete set null,
  add column if not exists withdrawn_at timestamptz;

alter table public.job_applications drop constraint if exists job_applications_note_len;
alter table public.job_applications add constraint job_applications_note_len check (note is null or char_length(note) <= 600);
alter table public.job_applications drop constraint if exists job_applications_answers_shape;
alter table public.job_applications add constraint job_applications_answers_shape check (jsonb_typeof(answers) = 'array' and jsonb_array_length(answers) <= 3 and octet_length(answers::text) <= 6000);
alter table public.job_applications drop constraint if exists job_applications_cv_source_valid;
alter table public.job_applications add constraint job_applications_cv_source_valid check (
  cv_source is null
  or (cv_source = 'builder' and cv_snapshot is not null and jsonb_typeof(cv_snapshot) = 'object' and octet_length(cv_snapshot::text) <= 300000)
  or (cv_source = 'upload' and cv_file_path is not null and length(cv_file_path) < 300
      and cv_file_mime in ('application/pdf', 'application/vnd.openxmlformats-officedocument.wordprocessingml.document'))
);
alter table public.job_applications drop constraint if exists job_applications_letter_source_valid;
alter table public.job_applications add constraint job_applications_letter_source_valid check (
  letter_source = 'none'
  or (letter_source = 'builder' and letter_snapshot is not null and jsonb_typeof(letter_snapshot) = 'object' and octet_length(letter_snapshot::text) <= 300000)
  or (letter_source = 'upload' and letter_file_path is not null and length(letter_file_path) < 300
      and letter_file_mime in ('application/pdf', 'application/vnd.openxmlformats-officedocument.wordprocessingml.document'))
);

-- Escrituras solo por la API (llave de servicio). La lectura sigue con las
-- políticas de 150: el postulante y el dueño del empleo, nadie más.
drop policy if exists "Applicants create applications" on public.job_applications;
drop policy if exists "Applicants withdraw applications" on public.job_applications;
drop policy if exists "Employers manage application status" on public.job_applications;
do $$declare r record;
begin
  for r in select policyname from pg_policies
    where schemaname = 'public' and tablename = 'job_applications' and cmd in ('INSERT', 'UPDATE', 'DELETE')
  loop
    execute format('drop policy %I on public.job_applications', r.policyname);
  end loop;
end $$;
revoke insert, update, delete on public.job_applications from anon, authenticated;
revoke all on public.job_applications from anon;
grant select on public.job_applications to authenticated;
grant all on public.job_applications to service_role;

-- ── 3. Borrador de la postulación (ida y vuelta al generador de CV) ─────────
-- Lo que la persona ya escribió (respuestas, nota, qué CV y qué carta) se
-- guarda en su cuenta: al volver del generador la página llega llena desde el
-- servidor, sin parpadeo. Solo del dueño.
create table if not exists public.job_application_drafts (
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  job_id uuid not null references public.job_posts(id) on delete cascade,
  datos jsonb not null default '{}'::jsonb check (jsonb_typeof(datos) = 'object' and octet_length(datos::text) <= 8000),
  updated_at timestamptz not null default now(),
  primary key (user_id, job_id)
);
alter table public.job_application_drafts enable row level security;
revoke all on public.job_application_drafts from public, anon, authenticated;
grant select, insert, update, delete on public.job_application_drafts to authenticated;
grant all on public.job_application_drafts to service_role;
drop policy if exists "Own application drafts: read" on public.job_application_drafts;
create policy "Own application drafts: read" on public.job_application_drafts for select to authenticated using (user_id = auth.uid());
drop policy if exists "Own application drafts: insert" on public.job_application_drafts;
create policy "Own application drafts: insert" on public.job_application_drafts for insert to authenticated with check (user_id = auth.uid());
drop policy if exists "Own application drafts: update" on public.job_application_drafts;
create policy "Own application drafts: update" on public.job_application_drafts for update to authenticated using (user_id = auth.uid()) with check (user_id = auth.uid());
drop policy if exists "Own application drafts: delete" on public.job_application_drafts;
create policy "Own application drafts: delete" on public.job_application_drafts for delete to authenticated using (user_id = auth.uid());

-- ── 4. Tarjetas en Mensajes ─────────────────────────────────────────────────
-- Una columna compartida (también la usan las solicitudes de cotización, 650):
-- null o un objeto con «type». La postulación llega como tarjeta.
alter table public.direct_messages add column if not exists card jsonb;
alter table public.direct_messages drop constraint if exists direct_messages_card_shape;
alter table public.direct_messages add constraint direct_messages_card_shape check (
  card is null or (jsonb_typeof(card) = 'object' and jsonb_typeof(card->'type') = 'string' and octet_length(card::text) <= 20000)
);

drop function if exists public.send_direct_message_atomic(uuid, uuid, text, jsonb);
create or replace function public.send_direct_message_atomic(
  p_conversation_id uuid,
  p_sender_id uuid,
  p_body text,
  p_attachment_urls jsonb default '[]'::jsonb,
  p_card jsonb default null
)
returns table (
  id uuid,
  conversation_id uuid,
  sender_id uuid,
  body text,
  attachment_urls jsonb,
  created_at timestamptz,
  card jsonb
)
language plpgsql
security definer
set search_path = public, auth
as $$
declare
  v_conversation public.direct_conversations%rowtype;
  v_message public.direct_messages%rowtype;
  v_now timestamptz := now();
  v_body text := btrim(coalesce(p_body, ''));
  v_attachments jsonb := coalesce(p_attachment_urls, '[]'::jsonb);
  v_last_message text;
begin
  if auth.role() <> 'service_role' then
    raise exception 'Direct messages must be sent through the application API' using errcode = '42501';
  end if;

  if jsonb_typeof(v_attachments) <> 'array' then
    raise exception 'Attachments must be an array' using errcode = '22023';
  end if;
  if jsonb_array_length(v_attachments) > 3 then
    raise exception 'Too many attachments' using errcode = '22023';
  end if;

  select * into v_conversation
  from public.direct_conversations
  where direct_conversations.id = p_conversation_id
  for update;

  if not found then
    raise exception 'Conversation not found' using errcode = 'P0002';
  end if;
  if v_conversation.status <> 'open' then
    raise exception 'Conversation is not open' using errcode = '42501';
  end if;
  if p_sender_id <> v_conversation.client_id and p_sender_id <> v_conversation.professional_profile_id then
    raise exception 'Sender is not a participant' using errcode = '42501';
  end if;
  if char_length(v_body) > 2000 or (char_length(v_body) = 0 and jsonb_array_length(v_attachments) = 0) then
    raise exception 'Message length is invalid' using errcode = '22023';
  end if;

  insert into public.direct_messages (conversation_id, sender_id, body, attachment_urls, card)
  values (p_conversation_id, p_sender_id, v_body, v_attachments, p_card)
  returning * into v_message;

  v_last_message := case
    when char_length(v_message.body) > 0 then v_message.body
    else 'Archivo adjunto'
  end;

  if p_sender_id = v_conversation.client_id then
    update public.direct_conversations
    set last_message = v_last_message,
        last_message_at = v_now,
        last_sender_id = p_sender_id,
        professional_archived_at = null,
        client_deleted_at = null,
        professional_deleted_at = null,
        professional_unread_count = professional_unread_count + 1,
        updated_at = v_now
    where direct_conversations.id = p_conversation_id;
  else
    update public.direct_conversations
    set last_message = v_last_message,
        last_message_at = v_now,
        last_sender_id = p_sender_id,
        client_archived_at = null,
        client_deleted_at = null,
        professional_deleted_at = null,
        client_unread_count = client_unread_count + 1,
        updated_at = v_now
    where direct_conversations.id = p_conversation_id;
  end if;

  return query
  select v_message.id, v_message.conversation_id, v_message.sender_id, v_message.body, v_message.attachment_urls, v_message.created_at, v_message.card;
end;
$$;
revoke all on function public.send_direct_message_atomic(uuid, uuid, text, jsonb, jsonb) from public, anon, authenticated;
grant execute on function public.send_direct_message_atomic(uuid, uuid, text, jsonb, jsonb) to service_role;

-- La tarjeta de postulación trae su propio aviso («Nueva postulación»): el
-- genérico «Nuevo mensaje» sobraría. Solo para ese tipo de tarjeta; las demás
-- tarjetas y todos los mensajes escritos siguen avisando como siempre.
create or replace function public.notify_direct_message_recipient()
returns trigger
language plpgsql
security definer
set search_path = public, auth
as $$
declare
  v_conversation public.direct_conversations%rowtype;
  v_receiver_id uuid;
  v_resumen text;
  v_pendiente uuid;
begin
  if new.card is not null and new.card->>'type' = 'job_application' then
    return new;
  end if;

  select * into v_conversation
  from public.direct_conversations
  where id = new.conversation_id;

  if not found then
    return new;
  end if;

  v_receiver_id := case
    when new.sender_id = v_conversation.client_id then v_conversation.professional_profile_id
    else v_conversation.client_id
  end;

  v_resumen := case
    when char_length(new.body) > 96 then left(new.body, 96) || '...'
    else new.body
  end;

  select n.id into v_pendiente
  from public.notifications as n
  where n.user_id = v_receiver_id
    and n.type = 'direct_message'
    and n.read = false
    and n.data->>'conversation_id' = new.conversation_id::text
  order by n.created_at desc
  limit 1;

  if v_pendiente is not null then
    update public.notifications
    set message = v_resumen,
        created_at = now()
    where id = v_pendiente;
    return new;
  end if;

  insert into public.notifications (user_id, type, title, message, data)
  values (
    v_receiver_id,
    'direct_message',
    'Nuevo mensaje',
    v_resumen,
    jsonb_build_object(
      'link', '/es/mensajes?conversation=' || new.conversation_id,
      'conversation_id', new.conversation_id,
      'booking_id', v_conversation.booking_id,
      'project_id', v_conversation.project_id
    )
  );

  return new;
end;
$$;

-- ── 5. Avisos: nueva postulación y cambio de estado ─────────────────────────
-- Los tipos 'job_application' y 'job_application_status' existen desde 159;
-- sus disparadores se retiraron en 210 porque nadie se postulaba en la app.
-- Vuelven, con el trato de usted y los estados de verdad. Campana y push (el
-- push sale de la cola de 167 al insertar el aviso). Ni correo ni SMS.
create or replace function public.notify_job_application_received()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_job_title text;
  v_employer uuid;
  v_name text;
begin
  select j.title, p.profile_id into v_job_title, v_employer
  from public.job_posts j join public.professionals p on p.id = j.employer_id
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
        'link', '/es/dashboard/profesional?mode=offer&tab=jobs&job=' || new.job_id::text || '&postulante=' || new.id::text,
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
  v_name text;
  v_label text;
begin
  if new.status is not distinct from old.status then
    return new;
  end if;
  select j.title, p.profile_id into v_job_title, v_employer
  from public.job_posts j join public.professionals p on p.id = j.employer_id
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
        'link', '/es/dashboard/profesional?mode=offer&tab=jobs&job=' || new.job_id::text || '&postulante=' || new.id::text,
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

drop trigger if exists trg_job_application_received_notification on public.job_applications;
create trigger trg_job_application_received_notification
  after insert on public.job_applications
  for each row execute function public.notify_job_application_received();
drop trigger if exists trg_job_application_status_notification on public.job_applications;
create trigger trg_job_application_status_notification
  after update of status on public.job_applications
  for each row execute function public.notify_job_application_status();

-- Los dos tipos tienen que seguir en la regla de avisos (159). Si alguna
-- migración los hubiera quitado, se agregan sin reescribir la lista.
do $$declare def text;
begin
  select pg_get_constraintdef(oid) into def from pg_constraint where conname = 'notifications_type_check' and conrelid = 'public.notifications'::regclass;
  if def is null then return; end if;
  if position('''job_application''' in def) > 0 and position('''job_application_status''' in def) > 0 then return; end if;
  alter table public.notifications drop constraint notifications_type_check;
  execute 'alter table public.notifications add constraint notifications_type_check check (((' || regexp_replace(def, '^CHECK \((.*)\)$', '\1')
    || ') OR (type = ANY (ARRAY[''job_application''::text, ''job_application_status''::text]))))';
end $$;

notify pgrst, 'reload schema';
commit;
