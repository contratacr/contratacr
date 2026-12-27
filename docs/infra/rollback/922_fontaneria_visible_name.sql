-- Undo 922: "Fontanería" again, at any time.
begin;
set local lock_timeout='5s';
update public.categories set name='Plomería' where id='plomeria' and name='Fontanería';
update public.professionals p set services=(select jsonb_agg(case when s.value->>'category'='plomeria' and s.value->>'name'='Fontanería' then jsonb_set(s.value,'{name}','"Plomería"') else s.value end order by s.ordinality)
  from jsonb_array_elements(p.services) with ordinality s)
 where jsonb_typeof(p.services)='array' and p.services @> '[{"category":"plomeria","name":"Fontanería"}]';
commit;
