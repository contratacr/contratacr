-- 962 (2026-12-30): the quota of the day could be passed by one (docs/infra/correo-do.md, section 4). claim_email_delivery (245) counted those sent and those on their way in two reads: one that was
-- accepted between them was in neither. Now it is one read. Nothing else changes. Independent of the rest. Undo: docs/infra/rollback/962_email_quota_one_read.sql.
begin;
set local lock_timeout='5s';
create or replace function public.claim_email_delivery(p_id uuid) returns jsonb
language plpgsql security definer set search_path=public,pg_temp as $$
declare mail email_deliveries; budget integer; held integer; threshold integer; recent timestamptz; due timestamptz; hist record;
begin
 -- Shared with legacy campaign reservations. Serialize daily capacity AND recipient state.
 perform pg_advisory_xact_lock(hashtextextended('outreach-daily',0));
 select * into mail from email_deliveries where id=p_id for update;
 if not found then return null; end if;
 perform pg_advisory_xact_lock(hashtextextended(mail.recipient,731));
 -- A crash after dispatch can mean Brevo accepted it. Never replay it blindly.
 update email_deliveries set status='uncertain',last_error='Worker interrupted; reconcile provider receipt',payload=null
 where recipient=mail.recipient and status='sending' and lease_until<now();
 select * into mail from email_deliveries where id=p_id;
 if mail.status not in ('queued','retry') or mail.available_at>now() then return null; end if;
 if mail.expires_at<now() then
  update email_deliveries set status='cancelled',payload=null,last_error='Expired' where id=p_id; return null; end if;
 if mail.purpose in ('activity','campaign','verification') and mail.user_id is not null and exists(select 1 from profiles where id=mail.user_id and (is_disabled is true or lower(email)<>mail.recipient)) then
  update email_deliveries set status='cancelled',payload=null,last_error='Account changed' where id=p_id; return null; end if;
 if exists(select 1 from email_delivery_suppressions where recipient=mail.recipient) or
 (mail.purpose in ('activity','campaign','verification') and exists(select 1 from email_bajas where lower(correo)=mail.recipient)) then
  update email_deliveries set status='cancelled',payload=null,last_error='Recipient suppressed' where id=p_id; return null; end if;
 if mail.purpose='verification' then
  if exists(select 1 from verification_email_history where user_id=mail.user_id and not history_confirmed) or not exists(select 1 from professionals where id=mail.professional_id and is_verified is not true and verification_status in ('pending','under_appeal') and is_banned is not true) then
   update email_deliveries set status='cancelled',payload=null,last_error='Verification no longer eligible' where id=p_id; return null; end if;
 end if;
 if exists(select 1 from email_deliveries where recipient=mail.recipient and id<>mail.id and status='sending') then
  update email_deliveries set available_at=now()+interval '2 minutes' where id=p_id; return null; end if;
 -- Requested account/security/support messages remain prompt. Other email waits.
 if mail.purpose in ('activity','campaign','verification') then
  select max(accepted_at) into recent from email_deliveries where recipient=mail.recipient;
  due:=recent+case when mail.purpose='activity' then interval '5 minutes' else interval '24 hours' end;
  if mail.purpose in ('campaign','verification') then
   due:=greatest(due,(select created_at+interval '24 hours' from profiles where id=mail.user_id));
   select max(t) into recent from (
    select accepted_at t from email_deliveries where recipient=mail.recipient and purpose in ('campaign','verification')
    union all select enviado_en from admin_campaign_sends where lower(email)=mail.recipient and (mail.campaign is null or campana<>mail.campaign)
    union all select h.historical_last_at from verification_email_history h join profiles p on p.id=h.user_id where lower(p.email)=mail.recipient
   ) dates;
   due:=greatest(due,recent+interval '14 days');
   -- Hold uncertain mail to this recipient; it might already be in their inbox.
   if exists(select 1 from email_deliveries where recipient=mail.recipient and id<>mail.id and status='uncertain') then
    update email_deliveries set available_at=now()+interval '1 day',last_error='Awaiting provider reconciliation' where id=p_id; return null; end if;
  end if;
  if due>now() then update email_deliveries set available_at=due where id=p_id; return null; end if;
 end if;
 -- Both in one read: one that is accepted in between would be in neither.
 select (select coalesce(sum(enviados),0) from email_cuota_diaria where dia=(now() at time zone 'UTC')::date),
  (select count(*) from email_deliveries where status in ('sending','uncertain') and accepted_at is null and reserved_day=(now() at time zone 'UTC')::date) into budget,held;
 threshold:=case mail.level when 'masivo' then 250 when 'normal' then 260 else 300 end;
 if budget+held>=threshold then
  update email_deliveries set available_at=(date_trunc('day',now() at time zone 'UTC')+interval '1 day 5 minutes') at time zone 'UTC',last_error='Daily quota reserved' where id=p_id; return null; end if;
 update email_deliveries set status='sending',attempts=attempts+1,attempt_token=gen_random_uuid(),lease_until=now()+interval '2 minutes',reserved_day=(now() at time zone 'UTC')::date,last_error=null
 where id=p_id returning * into mail;
 return to_jsonb(mail);
end $$;
commit;
