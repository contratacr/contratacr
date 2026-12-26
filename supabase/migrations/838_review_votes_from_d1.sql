-- 838 (2026-12-25): what D1 needs to repeat here the votes and reactions on the reviews of professionals that it saved first
-- (docs/infra/escrituras-d1.md, votos-d1.md). Needs 833 and 837.
--  1. apply_pro_review_votes and apply_review_reactions, for area_apply. To add one, the same functions as always decide (review_helpful_vote,
--     604, and review_react, 720): a hidden or deleted review, one's own review or profile, and the daily limits are refused here too.
--     To take one back nothing is asked: it is always allowed, also when the review was hidden meanwhile.
--  2. review_marks_today: how many new votes and reactions a person has in the last day, as those limits count them.
-- The counts are not stored anywhere: they are always the rows. Nothing calls these while REVIEW_VOTES_D1_WRITE is off. Service role only.
-- It waits here until it is applied; then it moves to supabase/migrations. Undo: docs/infra/rollback/838_review_votes_from_d1.sql (before that of 837).
begin;
set local lock_timeout='5s';

-- What those functions refuse, as area_apply expects it. Any other error is not an answer: it is tried again.
create function public.review_mark_refused(p_state text,p_hint text) returns boolean language sql immutable as $$
 select p_state='P0002' or (p_state in('42501','54000') and coalesce(p_hint like 'review\_%',false)) $$;

create function public.apply_pro_review_votes(p_key jsonb,p_row jsonb) returns text language plpgsql set search_path=public,pg_temp as $$
declare voter uuid:=(p_key->>0)::uuid;review uuid:=(p_key->>1)::uuid;hint text;
begin
 if p_row is null then update public.review_helpful_votes set active=false,updated_at=clock_timestamp() where review_id=review and voter_id=voter and active;
 else
  begin perform public.review_helpful_vote(voter,review,true);
  exception when others then
   get stacked diagnostics hint=pg_exception_hint;
   if public.review_mark_refused(sqlstate,hint) then raise exception 'Refused' using errcode='23514';end if;
   raise;
  end;
 end if;
 return jsonb_build_array(review,voter)::text;
end $$;

create function public.apply_review_reactions(p_key jsonb,p_row jsonb) returns text language plpgsql set search_path=public,pg_temp as $$
declare person uuid:=(p_key->>0)::uuid;kind text:=p_key->>1;review uuid:=(p_key->>2)::uuid;what text:=p_key->>3;hint text;
begin
 if kind is distinct from 'pro' then raise exception 'Invalid write request' using errcode='22023';end if;
 if p_row is null then delete from public.review_reactions r where r.review_kind=kind and r.review_id=review and r.user_id=person and r.reaction=what;
 else
  begin perform public.review_react(person,kind,review,what,true);
  exception when others then
   get stacked diagnostics hint=pg_exception_hint;
   if public.review_mark_refused(sqlstate,hint) then raise exception 'Refused' using errcode='23514';end if;
   raise;
  end;
 end if;
 return jsonb_build_array(kind,review,person,what)::text;
end $$;

create function public.review_marks_today(p_actor uuid) returns jsonb language sql stable set search_path=public,pg_temp as $$
 select jsonb_build_object(
  'votes',(select count(*) from public.dir_review_helpful_votes where voter_id=p_actor and created_at>clock_timestamp()-interval '1 day')
   +(select count(*) from public.review_helpful_votes where voter_id=p_actor and created_at>clock_timestamp()-interval '1 day'),
  'reactions',(select count(*) from public.review_reactions where user_id=p_actor and created_at>clock_timestamp()-interval '1 day')) $$;

do $$ declare f text;begin
 foreach f in array array['review_mark_refused(text,text)','apply_pro_review_votes(jsonb,jsonb)','apply_review_reactions(jsonb,jsonb)','review_marks_today(uuid)'] loop
  execute 'revoke all on function public.'||f||' from public,anon,authenticated';execute 'grant execute on function public.'||f||' to service_role';
 end loop;
end $$;
notify pgrst,'reload schema';
commit;
