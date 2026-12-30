-- Choosing a proposal in one step, and the requests may be saved in D1 (docs/infra/puerta-de-datos-publicaciones.md). Nothing is closed until their area goes.
--  * request_choose: the request, the proposal that is chosen and the others, together. Before, three calls: one cut in between left a chosen professional with the proposals still waiting.
--  * What tells the copies goes on with what the mirror brings. audit_user_row_change does not: the site writes its own history of each action, without the phone of the person.
-- Order: before the code that calls it, or after: without the function it chooses as before. Undo: docs/infra/rollback/995_data_requests.sql.
begin;
set local lock_timeout='5s';
create function public.request_choose(p_proposal uuid,p_client uuid,p_instead_of uuid default null) returns jsonb language plpgsql set search_path to 'public','pg_temp' as $$
declare x public.proposals;r public.projects;at timestamptz:=now();others text[];
begin
 select * into r from public.projects where id=(select project_id from public.proposals where id=p_proposal) for update;
 select * into x from public.proposals where id=p_proposal and project_id=r.id for update;
 if x.id is null or r.client_id is distinct from p_client then return '{"hecha":false,"ya":false,"title":null,"cuando":null,"otros":[]}';end if;
 -- Asked again for the one that is already chosen: the same as the first time.
 if r.status='in_progress' and r.accepted_professional_id=x.professional_id and x.status='accepted' and r.chosen_at is not null then
  select coalesce(array_agg(professional_id::text order by professional_id::text),'{}') into others from public.proposals where project_id=r.id and id<>x.id and status='declined' and updated_at=r.chosen_at;
  return jsonb_build_object('hecha',true,'ya',true,'title',r.title,'cuando',r.chosen_at,'otros',others);
 end if;
 if x.withdrawn_at is not null or not (case when p_instead_of is null then r.status='open' and x.status='pending'
  else coalesce(r.status='in_progress' and r.accepted_professional_id=p_instead_of and x.status='declined' and x.professional_id<>p_instead_of,false) end) then return '{"hecha":false,"ya":false,"title":null,"cuando":null,"otros":[]}';end if;
 update public.projects set status='in_progress',accepted_professional_id=x.professional_id,chosen_at=at,updated_at=at where id=r.id;
 update public.proposals set status='accepted',updated_at=at where id=x.id;
 with closed as(update public.proposals set status='declined',updated_at=at where project_id=r.id and id<>x.id and status=(case when p_instead_of is null then 'pending' else 'accepted' end) returning professional_id),
  told as(select professional_id::text p from closed union select p_instead_of::text where p_instead_of is not null)
 select coalesce(array_agg(p order by p),'{}') into others from told;
 return jsonb_build_object('hecha',true,'ya',false,'title',r.title,'cuando',at,'otros',others);
end $$;
revoke all on function public.request_choose(uuid,uuid,uuid) from public,anon,authenticated;
grant execute on function public.request_choose(uuid,uuid,uuid) to service_role;
insert into public.datos_tablas(tabla,area,siguen) values('projects','solicitudes','{area_sync_note_view,area_sync_note,area_sync_note_row,contact_copy_note}');
insert into public.datos_tablas(tabla,area,siguen) values('proposals','solicitudes','{area_sync_note,area_sync_note_row}');
insert into public.datos_tablas(tabla,area) values('request_whatsapp_backup','solicitudes');
notify pgrst,'reload schema';
commit;
