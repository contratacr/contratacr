-- The reactions on reviews (src/lib/datos/reacciones, docs/infra/puerta-de-datos.md). They are decided by looking at the review, of a business or of a professional: both areas go before this one
-- and come back after it.
create table datos_review_reactions(review_kind text not null,review_id text not null,user_id text not null,reaction text not null,created_at text not null,primary key(review_kind,review_id,user_id,reaction)) without rowid;
create index datos_review_reactions_user on datos_review_reactions(user_id,created_at);
insert into datos_areas(area) values('reacciones');
create trigger datos_areas_reacciones_despues before update of estado on datos_areas when new.area='reacciones' and new.estado='yendo' and old.estado='base' and (select count(*) from datos_areas where area in('resenas','resenas_pro') and estado='d1')<2 begin select raise(abort,'resenas and resenas_pro have to be in d1 first');end;
create trigger datos_areas_reacciones_antes before update of estado on datos_areas when new.area in('resenas','resenas_pro') and new.estado='volviendo' and exists(select 1 from datos_areas where area='reacciones' and estado<>'base') begin select raise(abort,'reacciones has to be back in base first');end;
