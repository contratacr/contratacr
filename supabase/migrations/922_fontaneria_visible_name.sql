-- 922 (2026-12-27): the service `plomeria` is shown as "Fontanería", the usual name of the trade in Costa Rica. Its id, its address and its English name stay the same; "plomero" and
-- "plomería" still find it. The name saved with each professional's services follows (as in 183), only where it was the catalogue's own. Undo: docs/infra/rollback/922_fontaneria_visible_name.sql.
begin;
set local lock_timeout='5s';
update public.categories set name='Fontanería' where id='plomeria' and name='Plomería';
update public.professionals p set services=(select jsonb_agg(case when s.value->>'category'='plomeria' and s.value->>'name'='Plomería' then jsonb_set(s.value,'{name}','"Fontanería"') else s.value end order by s.ordinality)
  from jsonb_array_elements(p.services) with ordinality s)
 where jsonb_typeof(p.services)='array' and p.services @> '[{"category":"plomeria","name":"Plomería"}]';
commit;
