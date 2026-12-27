-- Undo 0065 of D1 (docs/infra/comunidad-primero-d1.md), with `asks` and `visits` of `preguntas` in 0 and `pending_writes` without any of `preguntas`. No question, answer or visit is touched.
delete from copy_state where area='preguntas' and (k in('asks','visits') or k like 'asks\_%' escape '\' or k like 'visits\_%' escape '\');
delete from refused_changes where part='community';
