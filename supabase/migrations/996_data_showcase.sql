-- Offers, "about" and events of the businesses may move to D1 (docs/infra/puerta-de-datos.md, section 7). It moves nothing by itself. Needs 987 and 988. Undo: docs/infra/rollback/996_data_showcase.sql.
begin;
set local lock_timeout='5s';
do $$ begin
 if to_regclass('public.datos_tablas') is null then raise exception 'Apply 987_data_door first';end if;
end $$;

insert into public.datos_tablas(tabla,area,siguen) values('dir_place_offers','vitrina','{area_sync_note,area_sync_note_row,dir_sync_note_child}'),('dir_place_about','vitrina','{area_sync_note,area_sync_note_row,dir_sync_note_child}'),
 ('dir_events','vitrina','{area_sync_note,area_sync_note_row,area_sync_note_view,dir_sync_note_child}'),('dir_event_history','vitrina','{}');
insert into public.datos_tablas(tabla,area,compartida,parte,siguen) values('dir_place_actions','vitrina',true,'d.input->>''eventId'' is not null','{area_sync_note_view}'),('dir_moderation_log','vitrina',true,'d.kind=''event''','{area_sync_note_view,dir_sync_note_child}');

-- The places whose draft dir_account_erase_drafts (819) takes away: the engine takes their "about" first. The same conditions; only reads.
create function public.dir_account_draft_places(p_user uuid) returns jsonb language sql stable security invoker set search_path=public,pg_temp as $$
 select coalesce(jsonb_agg(distinct c.place_id),'[]') from public.dir_place_claims c join public.dir_places p on p.id=c.place_id
 where (c.claimant_id=p_user or exists(select 1 from public.dir_place_managers m where m.place_id=c.place_id and m.user_id=p_user) and not exists(select 1 from public.profiles u where u.id=c.claimant_id))
  and (c.method='owner_created' or c.self_signup) and p.status in('draft','hidden','removed') and p.name<>'Cuenta eliminada'
  and not (p.status='published' or exists(select 1 from public.dir_place_history h where h.place_id=p.id and (h.after->>'status' in('published','closed_permanently') or h.before->>'status' in('published','closed_permanently')))
   or exists(select 1 from public.dir_place_managers m where m.place_id=p.id and m.status='active' and m.user_id<>p_user)
   or exists(select 1 from public.dir_place_claims o where o.place_id=p.id and o.claimant_id<>p_user and o.status in('open','code_sent'))) $$;
revoke all on function public.dir_account_draft_places(uuid) from public,anon,authenticated;
grant execute on function public.dir_account_draft_places(uuid) to service_role;
notify pgrst,'reload schema';
commit;
