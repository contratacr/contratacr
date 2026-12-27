-- Undo 0055 of D1 (docs/infra/lo-del-dueno-primero-d1.md, section 9), with `answers` of `preguntas` in 0 and `pending_writes` without any `dir_answers`. No answer is touched.
drop index if exists dir_answers_day;
delete from copy_state where area='preguntas' and k in('leads','answers');
