-- The routes that asked the accounts server on their own (docs/infra/sesion-en-d1.md, section 8). Needs 0031, and 0029 to count.
-- `doors`: `off`, `compare` (Supabase answers and what is different is counted) or `on`; only a person changes it, and it counts from the next request, without a deployment.
insert into copy_state(area,k,v) values('sesiones','doors','off');
