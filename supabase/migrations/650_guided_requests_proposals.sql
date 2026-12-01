-- 650: solicitudes guiadas y propuestas estructuradas (2026-11-30).
--
-- En Facebook la gente publica un pedido vago y los profesionales comentan "yo le ayudo" con su número. Aquí es al
-- revés: la solicitud pregunta 3-5 cosas del servicio con opciones para tocar (guided_answers), admite fotos del
-- problema (photo_urls, que ya existía y ya estaba concedida en 175) y los profesionales responden con una PROPUESTA
-- con precio o rango (o "necesito visitar para cotizar"), cuándo pueden empezar y un mensaje corto. El cliente las
-- compara y elige; solo entonces el elegido puede ver su WhatsApp.
--
-- Todo es aditivo e idempotente. Las propuestas se retiraron en 210 (se borraron sus disparadores) y vuelven sin
-- disparadores: los avisos los escribe /api/projects/proposals, que también aplica las reglas.
--
-- * projects.contact_mode: 'whatsapp_direct' (lo de siempre: un profesional pide el WhatsApp desde el tablero) o
--   'proposals' (lo nuevo: el teléfono queda privado hasta que el cliente elige). Las filas existentes quedan en
--   'whatsapp_direct' porque se publicaron con esa promesa.
-- * projects.target_professional_id: una "Solicitar cotización" desde el perfil de UN profesional. No sale al tablero
--   (allow_direct_contact=false) ni se avisa a nadie más.
-- * proposals: price (ya existía) es el precio o el mínimo del rango; price_max el máximo; needs_visit=true cuando
--   el profesional necesita visitar para cotizar; start_when cuándo puede empezar. Sin límite de propuestas por
--   solicitud (decisión de Isaac) y sin orden por plan: el app las lista de la más nueva a la más vieja.
-- * direct_messages.card: tarjeta estructurada en /mensajes ({"type": "quote_request" | "proposal" | ..., ...}).
--   La migración 660 (postulaciones) agrega la misma columna con "add column if not exists".
-- * Una solicitud directa no la lee por PostgREST nadie más que su dueño y el profesional al que se le pidió.
-- * Seguridad: las propuestas se escriben solo por la API (cliente de servicio). Se quitan las políticas viejas que
--   dejaban a un profesional insertar cualquier fila y al dueño cambiar cualquier columna (precio incluido) desde el
--   navegador. Leer sigue igual: cada profesional ve solo la suya y el dueño ve las de su solicitud; nunca un
--   profesional ve la propuesta de otro.
-- * No se toca notifications_type_check: los tipos que se usan ya existen (new_project, proposal_received,
--   proposal_updated, project_proposal_accepted, project_proposal_declined).

begin;

alter table public.projects
  add column if not exists guided_answers jsonb not null default '{}'::jsonb,
  add column if not exists contact_mode text not null default 'whatsapp_direct',
  add column if not exists target_professional_id uuid references public.professionals(id) on delete set null,
  add column if not exists chosen_at timestamptz;

do $$ begin
  if not exists (select 1 from pg_constraint where conname = 'projects_contact_mode_check' and conrelid = 'public.projects'::regclass) then
    alter table public.projects add constraint projects_contact_mode_check check (contact_mode in ('whatsapp_direct', 'proposals'));
  end if;
  if not exists (select 1 from pg_constraint where conname = 'projects_guided_answers_object' and conrelid = 'public.projects'::regclass) then
    alter table public.projects add constraint projects_guided_answers_object check (jsonb_typeof(guided_answers) = 'object');
  end if;
end $$;

create index if not exists idx_projects_target_professional
  on public.projects (target_professional_id, created_at desc)
  where target_professional_id is not null;

-- Columnas sin datos de contacto: se pueden leer con la sesión del usuario, igual que el resto del recorte de 175.
grant select (guided_answers, contact_mode, target_professional_id, chosen_at) on public.projects to authenticated;

-- Una «Solicitar cotización» (target_professional_id) es solo para ese profesional: no entra en la política abierta
-- de 175 (que deja leer toda solicitud abierta a cualquier sesión). La lee su dueño (política de 010) y el profesional
-- al que se le pidió. El app lee con el cliente de servicio después de comprobar quién es quién; esto cierra la puerta
-- de PostgREST con la clave pública.
drop policy if exists "Open projects visible to authenticated users" on public.projects;
create policy "Open projects visible to authenticated users" on public.projects
  for select to authenticated using (status = 'open' and target_professional_id is null);
drop policy if exists "Target professional reads the direct request" on public.projects;
create policy "Target professional reads the direct request" on public.projects
  for select to authenticated using (
    target_professional_id is not null
    and exists (select 1 from public.professionals p where p.id = target_professional_id and p.profile_id = auth.uid())
  );

alter table public.proposals
  add column if not exists price_max integer,
  add column if not exists needs_visit boolean not null default false,
  add column if not exists start_when text,
  add column if not exists updated_at timestamptz not null default now();

do $$ begin
  if not exists (select 1 from pg_constraint where conname = 'proposals_start_when_check' and conrelid = 'public.proposals'::regclass) then
    alter table public.proposals add constraint proposals_start_when_check
      check (start_when is null or start_when in ('today', 'tomorrow', 'this_week', 'next_week', 'this_month', 'to_agree'));
  end if;
  if not exists (select 1 from pg_constraint where conname = 'proposals_price_range_check' and conrelid = 'public.proposals'::regclass) then
    alter table public.proposals add constraint proposals_price_range_check
      check ((price is null or price >= 0) and (price_max is null or (price is not null and price_max >= price)));
  end if;
end $$;

-- Las propuestas de una solicitud, de la más nueva a la más vieja (el orden que ve el cliente).
create index if not exists idx_proposals_project_created on public.proposals (project_id, created_at desc);

drop policy if exists "Pros can insert proposals" on public.proposals;
drop policy if exists "Project owners can update proposal status" on public.proposals;

alter table public.direct_messages add column if not exists card jsonb;

commit;

notify pgrst, 'reload schema';
