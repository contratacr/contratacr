-- 935: the tracking page of a work does not give the WhatsApp of a business whose account is closed, as 933 does with a suspended one. It has all of 933: it can be
-- applied without it. Needs 773. Undo: docs/infra/rollback/935_tracking_contact_closed.sql.
begin;
set local lock_timeout='5s';
create or replace function public.pro_work_tracking_public(p_token text) returns jsonb
language plpgsql stable security invoker set search_path=public,pg_temp as $$
declare t public.pro_work_tracking;w record;c record;p record;
begin
 if p_token is null or p_token !~ '^[A-Za-z0-9_-]{43}$' then return null;end if;
 select * into t from public.pro_work_tracking where token=p_token and revoked_at is null;
 if not found then return null;end if;
 select id,service,"clientId" into w from public.pro_work where user_id=t.user_id and id=t.work_id;
 if not found then return null;end if;
 select name into c from public.pro_clients where user_id=t.user_id and id=w."clientId";
 select pr.business_name,case when pr.is_banned is not true and pf.is_disabled is not true then pr.whatsapp end whatsapp,pr.slug,pf.full_name,pf.avatar_url into p
  from public.profiles pf left join public.professionals pr on pr.profile_id=pf.id where pf.id=t.user_id limit 1;
 return jsonb_build_object(
  'business',coalesce(nullif(btrim(p.business_name),''),nullif(btrim(p.full_name),''),'ContrataCR'),
  'logo',p.avatar_url,'whatsapp',p.whatsapp,'slug',p.slug,
  'clientFirstName',split_part(btrim(coalesce(c.name,'')),' ',1),
  'service',w.service,'status',t.status,'description',t.description,
  'receivedAt',to_char(t.created_at at time zone 'UTC','YYYY-MM-DD"T"HH24:MI:SS"Z"'),'promisedOn',t.promised_on,
  'balanceCents',case when t.show_balance then public.pro_work_tracking_balance(t.user_id,t.work_id) end,
  'events',coalesce((select jsonb_agg(jsonb_build_object('status',e.status,'note',e.note,'at',to_char(e.created_at at time zone 'UTC','YYYY-MM-DD"T"HH24:MI:SS"Z"')) order by e.created_at desc)
   from (select * from public.pro_work_tracking_events where user_id=t.user_id and work_id=t.work_id and created_at>=t.created_at order by created_at desc limit 50) e),'[]'::jsonb));
end $$;
revoke all on function public.pro_work_tracking_public(text) from public,anon,authenticated;
grant execute on function public.pro_work_tracking_public(text) to service_role;
commit;
