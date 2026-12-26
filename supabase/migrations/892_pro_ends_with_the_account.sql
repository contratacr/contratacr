-- 892 (2026-12-26): what Pro kept of an account after it was deleted (docs/infra/cuenta-eliminada.md, section 5).
-- 22 tables of Pro (receipts and histories, almost all) had no key to the account, so deleting it left their rows behind. Each one gets the key the others already have:
--  * by the owner of the business: 21 tables, plus the read marks of a conversation, which go with their appointment request;
--  * by the person, for what is only hers inside the business of somebody else: the order of Resumen, her notification settings and her saved views.
-- What is left of accounts deleted before is erased here. The histories still refuse any other change: the two rules that refused every deletion now accept the one of an account that no longer exists, as the rest.
-- It depends on nothing later than 465 and turns nothing on. Applying it twice does nothing the second time.
-- Undo: docs/infra/rollback/892_pro_ends_with_the_account.sql
begin;
set local lock_timeout='5s';

create or replace function public.pro_edition_history_immutable() returns trigger
language plpgsql security invoker set search_path=public,pg_temp as $$
begin
 -- Account deletion: the owner's profile is already gone, so the ON DELETE CASCADE of its edition events may proceed
 -- (same rule as the other immutable Pro histories, e.g. work-budget-local.sql). Anything else stays immutable.
 if tg_op='DELETE' and tg_table_name='pro_workspace_edition_events' then
  if not exists(select 1 from public.profiles where id=old.owner_id) then return old;end if;
 end if;
 -- 892: the receipts of whoever deleted the account. What the team did to others stays in the events.
 if tg_op='DELETE' and tg_table_name='pro_edition_actions' then
  if not exists(select 1 from public.profiles where id=old.actor_id) then return old;end if;
 end if;
 raise exception 'Immutable edition history' using errcode='23514';
end $$;
create or replace function public.pro_work_file_comparison_events_guard() returns trigger
language plpgsql security invoker set search_path=public,pg_temp as $$
begin
 if tg_op='DELETE' then if not exists(select 1 from public.profiles where id=old.owner_id) then return old;end if;end if;
 raise exception 'Comparison history is immutable' using errcode='22023';
end $$;

create temp table pro_account_keys(tbl text,col text,parent text) on commit drop;
insert into pro_account_keys
 select t,'owner_id','profiles' from unnest(array['pro_company_file_tag_actions','pro_company_trash_actions','pro_contract_history','pro_document_branding_actions','pro_document_branding_history',
  'pro_notification_actions','pro_notification_settings_history','pro_overview_layout_actions','pro_overview_layout_history','pro_owner_extras','pro_subcontractor_events','pro_time_history',
  'pro_work_file_comparison_events','pro_work_file_organizer_actions','pro_work_file_organizer_history','pro_work_timer_actions','pro_work_timer_history']) t
 union all values('pro_product_detail_actions','user_id','profiles'),('pro_product_detail_history','user_id','profiles'),('pro_subcontractor_actions','actor_id','profiles'),('pro_edition_actions','actor_id','profiles'),
  ('pro_work_message_reads','request_id','pro_appointment_requests')
 union all select t,'person_id','profiles' from unnest(array['pro_overview_layouts','pro_overview_layout_actions','pro_overview_layout_history','pro_notification_actions','pro_notification_settings_history',
  'pro_notification_event_extras','pro_task_center_view_heads']) t;
do $$declare k record;n bigint;begin
 for k in select *,tbl||'_'||col||'_account' as name from pro_account_keys order by tbl,col loop
  continue when exists(select 1 from pg_constraint where conrelid=to_regclass('public.'||k.tbl) and conname=k.name);
  -- The lock comes first: nobody adds a row between the cleaning and the key.
  execute format('alter table public.%I disable trigger user',k.tbl);
  execute format('delete from public.%I x where not exists(select 1 from public.%I p where p.id=x.%I)',k.tbl,k.parent,k.col);
  get diagnostics n=row_count;if n>0 then raise notice '%.%: % rows of accounts that no longer exist',k.tbl,k.col,n;end if;
  execute format('alter table public.%I enable trigger user',k.tbl);
  execute format('alter table public.%I add constraint %I foreign key(%I) references public.%I(id) on delete cascade',k.tbl,k.name,k.col,k.parent);
 end loop;
end $$;
notify pgrst,'reload schema';
commit;
