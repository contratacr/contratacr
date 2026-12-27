-- Questions, answers of anybody with an account and "Estoy aquí" in the page of a business, that D1 may be the first to save (docs/infra/comunidad-primero-d1.md). Needs 0006, 0024, 0027, 0051 and
-- 0055. It only adds two switches: no table changes, nothing is copied again, and before or after the code that knows them.
-- `asks` and `visits`: 0, as always; compare, the database saves and D1 only counts what it would have said (`asks_same`, `asks_db_no`, `asks_d1_no`; `visits_...`); 1, D1 first, with 920 in the
-- database. Back to 0 at any time: what waits is sent all the same.
-- Undo, with both in 0 and `pending_writes` without any of `preguntas`: docs/infra/rollback/d1_0065_community_first.sql.
insert into copy_state(area,k,v) values('preguntas','asks','0'),('preguntas','visits','0');
