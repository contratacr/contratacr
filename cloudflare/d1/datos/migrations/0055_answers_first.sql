-- The answers of a business to the questions of its page, that D1 may be the first to save (docs/infra/lo-del-dueno-primero-d1.md, section 9). Needs 0006, 0024, 0027 and 0051. It only
-- adds, after the code that knows it; no table changes and nothing is copied again. Off until `answers` is 1. Back to 0 at any time: what waits is sent all the same.
-- Undo, with `answers` in 0 and `pending_writes` without any `dir_answers`: docs/infra/rollback/d1_0055_answers_first.sql.
insert into copy_state(area,k,v) values('preguntas','leads','0'),('preguntas','answers','0');
create index dir_answers_day on dir_answers(created_at);
