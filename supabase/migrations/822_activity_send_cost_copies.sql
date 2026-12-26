-- 822 (2026-12-24): three more areas of the private copy (docs/infra/actividad-d1.md). Needs 809.
--  actividad: interaction_events, app_journey_events, growth_conversion_events (without what is sent to Meta).
--  envios: the state of the e-mail queue, the daily quota and the campaign sends. The text of a message, its subject and the
--   token of an attempt never leave this database.
--  costos: the costs that the panel keeps.
-- No table changes. The queues are still claimed only here (claim_email_delivery, claim_outreach_email,
-- claim_growth_conversions): these copies are only read. Nothing is noted until a copy asks (two days without one: nothing).
-- Service role only. Undo: docs/infra/rollback/822_activity_send_cost_copies.sql (before that of 809).
begin;
set local lock_timeout='5s';

insert into public.area_sync_tables(tbl,area,keys,cols) values
 ('interaction_events','actividad','{id}',null),
 ('app_journey_events','actividad','{event_id}',null),
 ('growth_conversion_events','actividad','{event_id}','{event_id,is_baseline,action,audience,actor_hash,attribution,status,attempts,next_attempt_at,locked_at,sent_at,delivery_mode,created_at}'),
 ('email_deliveries','envios','{id}','{id,event_key,recipient,purpose,level,user_id,professional_id,verification_sequence,campaign,status,attempts,available_at,expires_at,created_at,lease_until,reserved_day,provider_id,accepted_at,delivered_at,bounced_at,opened_at,clicked_at,last_error}'),
 ('email_delivery_suppressions','envios','{recipient}',null),
 ('email_cuota_diaria','envios','{dia,nivel}',null),
 ('admin_campaign_sends','envios','{id}',null),
 ('admin_cost_services','costos','{service_id}',null),
 ('admin_cost_entries','costos','{id}',null);
insert into public.area_sync_state(area) values('actividad'),('envios'),('costos');

do $$ declare t record;args text;begin
 for t in select * from public.area_sync_tables where area in('actividad','envios','costos') loop
  select quote_literal(t.area)||string_agg(','||quote_literal(c),'' order by n) into args from unnest(t.keys) with ordinality x(c,n);
  execute format('create trigger area_sync_note_insert after insert on public.%I referencing new table as changed for each statement execute function public.area_sync_note(%s)',t.tbl,args);
  execute format('create trigger area_sync_note_update after update on public.%I referencing old table as before new table as changed for each statement execute function public.area_sync_note(%s)',t.tbl,args);
  execute format('create trigger area_sync_note_delete after delete on public.%I referencing old table as changed for each statement execute function public.area_sync_note(%s)',t.tbl,args);
 end loop;
end $$;
notify pgrst,'reload schema';
commit;
