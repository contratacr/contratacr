-- 905 (2026-12-26): what D1 needs to repeat here the votes and reactions on the reviews of places, and the reviews written with an account, that it saved first
-- (docs/infra/escrituras-d1.md, votos-d1.md section 6). Needs 261, 274, 277, 604, 720, 809, 833, 838 and 904.
--  apply_dir_review_helpful_votes and apply_review_reactions (838, now also `place`): to add one, the same functions as always decide (604, 720). To take one back nothing is asked.
--  apply_dir_reviews: a review of a place, new or corrected. dir_review_submit (274) decides: a public place, not one's own, ten new ones a day.
--  apply_pro_review_states: a review of a professional, new or corrected. D1 only has its state; what it says comes with it (`carried`). The name and the e-mail of whoever
--   writes are read here, never sent. Not on one's own profile, nor with a restriction, nor on what the team withdrew (261). The contact it names has to be of that person with that professional.
-- A correction that is refused leaves the review as it was, and D1 takes that one. A new one that is refused leaves D1. Received twice, it is done once.
-- Nothing calls the new ones while REVIEW_VOTES_D1_WRITE or `scope` of `votos` are off. No table changes. Service role only.
-- Undo: docs/infra/rollback/905_reviews_from_d1.sql (before that of 904 and 838).
begin;
set local lock_timeout='5s';

create function public.apply_dir_review_helpful_votes(p_key jsonb,p_row jsonb) returns text language plpgsql set search_path=public,pg_temp as $$
declare voter uuid:=(p_key->>0)::uuid;review uuid:=(p_key->>1)::uuid;hint text;
begin
 if p_row is null then update public.dir_review_helpful_votes set active=false,updated_at=clock_timestamp() where review_id=review and voter_id=voter and active;
 else
  begin perform public.dir_review_helpful_vote(voter,(select p.slug from public.dir_reviews r join public.dir_places p on p.id=r.place_id where r.id=review),review,true);
  exception when others then
   get stacked diagnostics hint=pg_exception_hint;
   if public.review_mark_refused(sqlstate,hint) then raise exception 'Refused' using errcode='23514';end if;
   raise;
  end;
 end if;
 return jsonb_build_array(review,voter)::text;
end $$;

create or replace function public.apply_review_reactions(p_key jsonb,p_row jsonb) returns text language plpgsql set search_path=public,pg_temp as $$
declare person uuid:=(p_key->>0)::uuid;kind text:=p_key->>1;review uuid:=(p_key->>2)::uuid;what text:=p_key->>3;hint text;
begin
 if kind is null or kind not in('pro','place') then raise exception 'Invalid write request' using errcode='22023';end if;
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

create function public.apply_dir_reviews(p_key jsonb,p_row jsonb) returns text language plpgsql set search_path=public,pg_temp as $$
declare person uuid:=(p_key->>0)::uuid;place uuid:=(p_key->>1)::uuid;x public.dir_reviews;hint text;
begin
 select * into x from public.dir_reviews where author_id=person and place_id=place;
 -- Nothing is ever deleted from here; and what is already as it was sent is not a change.
 if x.id is not null and (p_row is null or (x.rating,x.comment,x.author_name_snapshot) is not distinct from ((p_row->>'rating')::numeric,p_row->>'comment',p_row->>'author_name_snapshot')) then
  return jsonb_build_array(x.id)::text;end if;
 if p_row is null or not exists(select 1 from public.profiles where id=person) then raise exception 'Refused' using errcode='23514';end if;
 begin
  perform public.dir_review_submit(person,jsonb_build_object('actionId',gen_random_uuid(),'reviewId',coalesce(x.id,(p_row->>'id')::uuid),'slug',(select slug from public.dir_places where id=place),
   'revision',coalesce(x.revision,0),'rating',(p_row->>'rating')::numeric,'comment',p_row->>'comment','authorName',p_row->>'author_name_snapshot'));
 exception when others then
  get stacked diagnostics hint=pg_exception_hint;
  -- Any other error (a lock, a permission, a change at the same time) is not an answer: it is tried again.
  if not(sqlstate in('P0002','22023','P0001') or sqlstate like '23%' or (sqlstate in('42501','54000') and coalesce(hint like 'dir\_review%',false))) then raise;end if;
  if x.id is null then raise exception 'Refused' using errcode='23514';end if;
 end;
 return jsonb_build_array(coalesce(x.id,(p_row->>'id')::uuid))::text;
end $$;

create function public.apply_pro_review_states(p_key jsonb,p_row jsonb) returns text language plpgsql set search_path=public,pg_temp as $$
declare person uuid:=(p_key->>0)::uuid;pro uuid:=(p_key->>1)::uuid;d jsonb:=p_row->'carried';x public.reviews;f public.profiles;contact uuid;service text;allowed boolean;
begin
 select * into x from public.reviews where client_id=person and professional_id=pro for update;
 select * into f from public.profiles where id=person;
 allowed:=coalesce(jsonb_typeof(d)='object',false) and f.id is not null and exists(select 1 from public.professionals p where p.id=pro and p.profile_id is distinct from person and p.is_banned is not true)
  and not exists(select 1 from public.moderation_restrictions s where s.user_id=person and s.expires_at>clock_timestamp())
  and not exists(select 1 from public.moderation_holds h where h.target_type='review' and h.target_id=x.id and h.active);
 if x.id is not null then
  if allowed and (x.rating,x.comment) is distinct from ((d->>'rating')::numeric,d->>'comment') then
   begin update public.reviews set rating=(d->>'rating')::numeric,comment=d->>'comment',edited_at=(d->>'at')::timestamptz where id=x.id;
   exception when integrity_constraint_violation or raise_exception then null;-- it stays as it was
   end;
  end if;
  return jsonb_build_array(x.id)::text;
 end if;
 if not allowed then raise exception 'Refused' using errcode='23514';end if;
 select c.id,left(c.service_name,80) into contact,service from public.whatsapp_contact_followups c where c.id=(d->>'contact')::uuid and c.client_id=person and c.professional_id=pro;
 insert into public.reviews(id,professional_id,client_id,client_name_snapshot,client_email_snapshot,rating,comment,whatsapp_contact_id,job_title,created_at,created_source_host,created_app_environment,created_supabase_project_ref)
  values((p_row->>'id')::uuid,pro,person,f.full_name,f.email,(d->>'rating')::numeric,d->>'comment',contact,service,(d->>'at')::timestamptz,d->'from'->>'created_source_host',d->'from'->>'created_app_environment',d->'from'->>'created_supabase_project_ref');
 return jsonb_build_array((p_row->>'id')::uuid)::text;
end $$;

do $$ declare f text;begin
 foreach f in array array['apply_dir_review_helpful_votes(jsonb,jsonb)','apply_review_reactions(jsonb,jsonb)','apply_dir_reviews(jsonb,jsonb)','apply_pro_review_states(jsonb,jsonb)'] loop
  execute 'revoke all on function public.'||f||' from public,anon,authenticated';execute 'grant execute on function public.'||f||' to service_role';
 end loop;
end $$;
notify pgrst,'reload schema';
commit;
