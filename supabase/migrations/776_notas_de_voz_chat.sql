-- Notas de voz en el chat directo (2026-12-17). Idempotente y segura para test.
-- El audio vive en R2 (binding PLACE_PHOTOS, llave <host>/mensajes-voz/<conversación>/<uuid>.<ext>) y solo se sirve
-- por /api/direct-chat/voz/<mensaje> a las dos partes. La fila guarda el tipo, la llave y la duración; el texto del
-- mensaje es la vista previa («Nota de voz (0:23)»), así la bandeja, el push y el correo no cambian.
-- Las columnas nuevas quedan bajo las mismas políticas RLS de direct_messages (lectura solo para participantes;
-- la escritura sigue siendo solo por la API con service_role).

alter table public.direct_messages add column if not exists message_type text not null default 'texto';
alter table public.direct_messages add column if not exists voice_key text;
alter table public.direct_messages add column if not exists voice_duration_ms integer;

alter table public.direct_messages drop constraint if exists direct_messages_voice_shape;
alter table public.direct_messages add constraint direct_messages_voice_shape check (
  (message_type = 'texto' and voice_key is null and voice_duration_ms is null)
  or (message_type = 'voz' and voice_duration_ms between 1 and 120000
      and (voice_key is null or (char_length(voice_key) <= 300 and voice_key ~ '/mensajes-voz/[0-9a-f-]{36}/[0-9a-f-]{36}\.(webm|ogg|m4a)$')))
);
-- voice_key null + tipo voz = nota eliminada para todos (el objeto de R2 ya se borró).

-- Envío atómico: el mensaje (con la misma regla de participantes, bloqueo y contadores que el texto) y sus datos de
-- voz en UNA transacción, para que quien recibe nunca vea la fila a medias.
create or replace function public.send_direct_voice_message_atomic(
  p_conversation_id uuid,
  p_sender_id uuid,
  p_body text,
  p_voice_key text,
  p_voice_duration_ms integer
)
returns table (
  id uuid,
  conversation_id uuid,
  sender_id uuid,
  body text,
  attachment_urls jsonb,
  created_at timestamptz,
  message_type text,
  voice_key text,
  voice_duration_ms integer
)
language plpgsql
security definer
set search_path = public, auth
as $$
declare
  v_id uuid;
begin
  if auth.role() <> 'service_role' then
    raise exception 'Direct messages must be sent through the application API' using errcode = '42501';
  end if;
  if p_voice_key is null or p_voice_key !~ ('/mensajes-voz/' || p_conversation_id::text || '/[0-9a-f-]{36}\.(webm|ogg|m4a)$') then
    raise exception 'Invalid voice key' using errcode = '22023';
  end if;

  select s.id into v_id
  from public.send_direct_message_atomic(p_conversation_id, p_sender_id, p_body, '[]'::jsonb) s;

  update public.direct_messages m
  set message_type = 'voz', voice_key = p_voice_key, voice_duration_ms = p_voice_duration_ms
  where m.id = v_id;

  return query
  select m.id, m.conversation_id, m.sender_id, m.body, m.attachment_urls, m.created_at, m.message_type, m.voice_key, m.voice_duration_ms
  from public.direct_messages m where m.id = v_id;
end;
$$;

revoke all on function public.send_direct_voice_message_atomic(uuid, uuid, text, text, integer) from public, anon, authenticated;
grant execute on function public.send_direct_voice_message_atomic(uuid, uuid, text, text, integer) to service_role;

notify pgrst, 'reload schema';
