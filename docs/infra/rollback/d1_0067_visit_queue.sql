-- Undo 0067 of D1 (docs/infra/visitas-en-grupo.md), with `mode` and `profiles` in `off`, `visit_queue` empty and VISITS_D1_WRITE in 0 and deployed. No counted visit is touched.
drop table if exists visit_queue;
drop table if exists visit_state;
