-- 597 (directory, 2026-11-29, Supabase IO budget, docs/infra/supabase-io-budget.md): the test project (Nano compute,
-- 0.5 GB RAM, work_mem 4 MB) ran out of its daily disk IO burst budget. Measured on the local stack (44k published
-- places, EXPLAIN (ANALYZE, BUFFERS)): every section search spilled the candidate rows of dir_search_candidates (a
-- plpgsql set-returning function, materialised in a tuplestore) to temporary files on disk:
--   dir_search('restaurantes')  temp read/written 777 blocks (~6 MB)  → 0 with work_mem 16 MB
--   dir_facets('restaurantes')  temp 777 blocks (~6 MB)               → 0
--   dir_search('lugares')       temp 4951 blocks (~40 MB)             → still spills below 64 MB (served from the edge
--                                                                       cache instead, src/lib/edge-cache/public-rpc.ts)
-- Temporary files are real disk reads and writes (the shared-buffer hits are not), so each uncached section page cost
-- ~12 MB of disk IO. 16 MB only for these two readers (never the server default) keeps the memory bounded on Nano.
-- Indexes: none are missing for these readers. Every per-row lookup already has one (dir_place_hours PK (place_id,…),
-- dir_place_media (place_id,sort), dir_reservation_settings PK, dir_places slug unique and (vertical_id,status,…));
-- a partial dir_place_media(place_id) where status='active' was measured and saved nothing (40626 → 40364 hits).
-- IMPORTANT: CREATE OR REPLACE FUNCTION replaces the function settings. A later migration that redefines dir_search
-- or dir_facets must repeat «set work_mem='16MB'» (or this ALTER) or the spill comes back.
begin;
alter function public.dir_search(text,text,jsonb,double precision,double precision,double precision,text,jsonb,integer) set work_mem='16MB';
alter function public.dir_facets(text,text,jsonb,double precision,double precision,double precision) set work_mem='16MB';
commit;
