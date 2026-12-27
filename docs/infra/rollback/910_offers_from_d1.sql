-- Undo 910 (docs/infra/lo-del-dueno-primero-d1.md), before that of 909 and after those of 911 on. First `offers` of `ficha` in 0 in D1, and `pending_writes` without any `dir_place_offers`: what is still there
-- could no longer reach this database. No offer is touched.
begin;
set local lock_timeout='5s';
drop function if exists public.apply_dir_place_offers(jsonb,jsonb);
drop function if exists public.place_change_allowed(uuid,jsonb);
notify pgrst,'reload schema';
commit;
