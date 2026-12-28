-- Undo 936 (docs/infra/reglas-de-publicaciones.md), after those of 938 and 937. Without the table every rule is off: nothing else changes.
begin;
set local lock_timeout='5s';
drop function if exists public.publication_rule_set(text,text);
drop table if exists public.publication_rules;
notify pgrst,'reload schema';
commit;
