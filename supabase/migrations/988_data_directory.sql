-- The areas of the directory that may move to D1 (docs/infra/puerta-de-datos.md, section 7). It moves nothing by itself: a table is closed only when its area goes. Undo: docs/infra/rollback/988_data_directory.sql.
begin;
set local lock_timeout='5s';
do $$ begin
 if to_regclass('public.datos_tablas') is null then raise exception 'Apply 987_data_door first';end if;
end $$;

-- `siguen`: what tells the copies goes on running with the mirror.
insert into public.datos_tablas(tabla,area,siguen) values('dir_questions','preguntas','{area_sync_note,area_sync_note_row,area_sync_note_view}'),('dir_answers','preguntas','{area_sync_note,area_sync_note_row,area_sync_note_view}'),('dir_qa_flags','preguntas','{area_sync_note_view}');
insert into public.datos_tablas(tabla,area,compartida,parte,siguen) values('dir_place_actions','preguntas',true,'d.input->>''questionId'' is not null or d.input->>''targetKind'' in(''question'',''answer'')','{area_sync_note_view}'),('dir_moderation_log','preguntas',true,'d.kind in(''question'',''answer'')','{area_sync_note_view,dir_sync_note_child}');

-- "Estoy aquí": with its questions, as its old copy.
insert into public.datos_tablas(tabla,area,siguen) values('dir_place_checkins','preguntas','{area_sync_note,area_sync_note_row}');

insert into public.datos_tablas(tabla,area,siguen) values('dir_reviews','resenas','{area_sync_note,area_sync_note_row,area_sync_note_view,dir_sync_note_child,dir_reviews_aggregate}'),('dir_review_flags','resenas','{area_sync_note,area_sync_note_row,area_sync_note_view}'),
 ('dir_review_helpful_votes','resenas','{area_sync_note,area_sync_note_row,area_sync_note_view}'),('dir_review_reply_history','resenas','{area_sync_note,area_sync_note_row,area_sync_note_view}');
insert into public.datos_tablas(tabla,area,compartida,parte,siguen) values('dir_place_actions','resenas',true,'d.input->>''reviewId'' is not null','{area_sync_note_view}'),('dir_moderation_log','resenas',true,'d.kind in(''review'',''reply'')','{area_sync_note_view,dir_sync_note_child}');

insert into public.datos_tablas(tabla,area,siguen) values('dir_place_attribute_answers','atributos','{area_sync_note,area_sync_note_row,dir_sync_note_child}');

-- When an account is deleted, what the engine already erased is not touched again: on a closed table even an update that changes nothing would stop the deletion.
do $$ declare src text;was text;now_ text;r text[];begin
 src:=pg_get_functiondef('public.dir_claims_end_with_account()'::regprocedure);
 foreach r slice 1 in array array[
  ['moderation_status=''hidden'',author_name_snapshot=nobody,comment=gone where author_id=old.id;','moderation_status=''hidden'',author_name_snapshot=nobody,comment=gone where author_id=old.id and (moderation_status,author_name_snapshot,comment) is distinct from (''hidden'',nobody,gone);'],
  ['author_name_snapshot=nobody,body=gone where author_id=old.id;','author_name_snapshot=nobody,body=gone where author_id=old.id and (status,author_name_snapshot,body) is distinct from (''hidden'',nobody,gone);'],
  ['where author_id=old.id and member_id is null and not is_owner;','where author_id=old.id and member_id is null and not is_owner and (status,author_name_snapshot,body) is distinct from (''hidden'',nobody,gone);']
 ] loop
  was:=r[1];now_:=r[2];if (length(src)-length(replace(src,was,'')))/length(was)<>1 then raise exception 'dir_claims_end_with_account is not the one of 817: %',was;end if;src:=replace(src,was,now_);
 end loop;
 execute src;
end $$;
commit;
