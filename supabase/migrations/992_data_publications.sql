-- 992 (2026-12-30): the areas of applications, contacts and publications that can be saved in D1 (docs/infra/puerta-de-datos-publicaciones.md). Needs 987. Off: nothing is closed until datos_areas says so.
--  * datos_tablas: which tables each one closes.
--  * cleanup_operational_retention no longer deletes contacts: nothing in Supabase may write a table that D1 has. No job runs that function today.
-- Undo: docs/infra/rollback/992_data_publications.sql.
begin;
set local lock_timeout='5s';
-- `siguen`: what tells the copies of the profiles and of the contacts (793, 832) goes on with what the mirror brings.
insert into public.datos_tablas(tabla,area,siguen) values('cv_documents','curriculum','{prof_sync_note_cv}'),('professional_cv_files','curriculum','{prof_sync_note_child}'),('job_application_drafts','curriculum','{}');
insert into public.datos_tablas(tabla,area,siguen) values('whatsapp_contact_followups','seguimientos','{area_sync_note_view}'),('trabajos_reportados','seguimientos','{}');
insert into public.datos_tablas(tabla,area) values('publication_rules','rondas'),('publication_round_log','rondas');

CREATE OR REPLACE FUNCTION public.cleanup_operational_retention()
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
  deleted_ai integer := 0;
  deleted_slots integer := 0;
  deleted_notifications integer := 0;
  deleted_audit integer := 0;
  deleted_interactions integer := 0;
begin
  if to_regclass('public.ai_chat_sessions') is not null then
    delete from public.ai_chat_sessions
    where updated_at < now() - interval '7 days';
    get diagnostics deleted_ai = row_count;
  end if;

  if to_regclass('public.availability_slots') is not null then
    delete from public.availability_slots
    where slot_date < current_date - 7
       or slot_date > current_date + 120;
    get diagnostics deleted_slots = row_count;
  end if;

  if to_regclass('public.notifications') is not null then
    delete from public.notifications
    where (read = true and created_at < now() - interval '90 days')
       or created_at < now() - interval '365 days';
    get diagnostics deleted_notifications = row_count;
  end if;

  if to_regclass('public.user_action_audit') is not null then
    delete from public.user_action_audit
    where entity_table = 'availability_slots'
       or action like 'availability_slots.%'
       or created_at < now() - interval '90 days';
    get diagnostics deleted_audit = row_count;
  end if;

  if to_regclass('public.interaction_events') is not null then
    delete from public.interaction_events
    where created_at < now() - interval '180 days';
    get diagnostics deleted_interactions = row_count;
  end if;

  return jsonb_build_object(
    'ai_chat_sessions', deleted_ai,
    'availability_slots', deleted_slots,
    'notifications', deleted_notifications,
    'user_action_audit', deleted_audit,
    'interaction_events', deleted_interactions
  );
end;
$function$;
commit;
