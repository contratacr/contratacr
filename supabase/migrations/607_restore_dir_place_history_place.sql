-- 607 (infra, 2026-11-30): restore dir_place_history_place, dropped by 605. The comment of 605 says history is never
-- read by place; that is wrong: the trusted e-mail check of claims (272) reads dir_place_history by place_id. The index
-- showed idx_scan = 0 only because few claims run on test; without it each check scans the whole table (about 100 MB).
-- dir_places_search stays dropped (dir_search only uses search_tsv inside an OR, where the GIN index cannot serve it).
-- Idempotent.
begin;
create index if not exists dir_place_history_place on public.dir_place_history(place_id,id);
commit;
