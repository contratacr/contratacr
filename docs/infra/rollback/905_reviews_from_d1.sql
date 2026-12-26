-- Undo 905 (docs/infra/votos-d1.md, section 6), before that of 904 and of 838. First `scope` of `votos` in `off` in D1 and `pending_writes` without anything of `votos`: what is
-- still there could no longer reach this database. apply_review_reactions is again that of 838. No review, vote or reaction is touched.
begin;
set local lock_timeout='5s';
drop function if exists public.apply_dir_review_helpful_votes(jsonb,jsonb);
drop function if exists public.apply_dir_reviews(jsonb,jsonb);
drop function if exists public.apply_pro_review_states(jsonb,jsonb);

create or replace function public.apply_review_reactions(p_key jsonb,p_row jsonb) returns text language plpgsql set search_path=public,pg_temp as $$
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

notify pgrst,'reload schema';
commit;
