-- 827 (2026-12-25): the list of cantons of the database gets the five that the site already offers and it did not have, and today's
-- name of two of them. Without them a row with one of those cantons was refused by its foreign key. Same ids as
-- src/lib/data/cr-geography.ts. Only adds: the two old ids stay, with nothing pointing at them. Undo: docs/infra/rollback/827_missing_cantons.sql
begin;
set local lock_timeout='5s';
insert into public.cantones(id,name,provincia_id) values
 ('sj-tu','Turrubares','sj'),('al-rc','Río Cuarto','al'),('pu-pa','Parrita','pu'),('pu-mv','Monteverde','pu'),('pu-pj','Puerto Jiménez','pu')
 on conflict(id) do nothing;
update public.cantones set name='Sarchí' where id='al-va' and name='Valverde Vega';
update public.cantones set name='Quepos' where id='pu-ag' and name='Aguirre';
update public.projects set canton_id=case canton_id when 'sj-tu2' then 'sj-tu' else 'pu-pa' end where canton_id in('sj-tu2','pu-pa2');
update public.professionals set canton_id=case canton_id when 'sj-tu2' then 'sj-tu' else 'pu-pa' end where canton_id in('sj-tu2','pu-pa2');
commit;
