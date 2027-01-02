-- Undoes 993 (docs/infra/moderacion-en-d1.md). Before: `moderacion`, `promociones` and `reacciones` in `base` (datos_areas, in D1), nothing of it in `datos_espejo` and no decision halfway.
begin;
set local lock_timeout='5s';
do $$ begin
 if exists(select 1 from public.datos_tablas where area in('moderacion','promociones','resenas_pro','reacciones') and cerrada) then raise exception 'One of these areas is still in D1';end if;
 if exists(select 1 from public.moderation_marks where accion is not null) then raise exception 'There is a decision halfway: end it first';end if;
end $$;
delete from public.datos_tablas where area in('moderacion','promociones','resenas_pro','reacciones');
drop trigger moderation_marks_note on public.moderation_holds;
drop trigger moderation_marks_note on public.moderation_restrictions;
drop function public.account_deletion_refs(uuid);
drop function public.review_photo_note(uuid,uuid,uuid,text,text,text,text);
drop function public.review_photo_decide(uuid,uuid,text,text,text);
drop function public.moderation_marks_different();
drop function public.moderation_finish(text,uuid,uuid,boolean,timestamptz,jsonb,uuid);
drop function public.moderation_begin(text,uuid,text,uuid);
drop function public.moderate_content_once(uuid,text,uuid,text,text,uuid,integer,jsonb);
drop function public.moderation_marks_note();
drop table public.moderation_marks;
delete from public.datos_versiones where tabla in('moderation_marks','professional_offers','reviews','review_photos','review_helpful_votes','review_reactions');
notify pgrst,'reload schema';
commit;
