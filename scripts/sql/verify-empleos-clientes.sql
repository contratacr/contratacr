-- Verificacion de la migracion 775 (empleos de clientes) contra una base LOCAL
-- con todas las migraciones aplicadas. Todo corre dentro de una transaccion que
-- se revierte: no deja datos. Usar con scripts/verify-empleos-clientes-local.mjs.
begin;
create or replace function pg_temp.como(p_uid uuid) returns void language plpgsql as $$
begin
  perform set_config('request.jwt.claims', json_build_object('sub', p_uid, 'role', 'authenticated')::text, true);
  execute 'set local role authenticated';
end $$;
create or replace function pg_temp.como_anon() returns void language plpgsql as $$
begin
  perform set_config('request.jwt.claims', '', true);
  execute 'set local role anon';
end $$;
create or replace function pg_temp.servicio() returns void language plpgsql as $$
begin
  execute 'reset role';
  perform set_config('request.jwt.claims', json_build_object('role', 'service_role')::text, true);
end $$;
create or replace function pg_temp.fallo(p_sql text) returns text language plpgsql as $$
begin
  execute p_sql;
  return null;
exception when others then return sqlstate;
end $$;

create temp table ids as select
  gen_random_uuid() a, gen_random_uuid() b, gen_random_uuid() pro, gen_random_uuid() prof_id,
  gen_random_uuid() ep_a, gen_random_uuid() job_a, gen_random_uuid() job_pro;
grant all on ids to public;
insert into auth.users (id, instance_id, aud, role, email) select a, '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'a-' || a || '@example.test' from ids;
insert into auth.users (id, instance_id, aud, role, email) select b, '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'b-' || b || '@example.test' from ids;
insert into auth.users (id, instance_id, aud, role, email) select pro, '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'p-' || pro || '@example.test' from ids;
insert into public.profiles (id, full_name, email, role) select a, 'Cliente A', 'a-' || a || '@example.test', 'client' from ids on conflict (id) do update set full_name = excluded.full_name, role = excluded.role;
insert into public.profiles (id, full_name, email, role) select b, 'Cliente B', 'b-' || b || '@example.test', 'client' from ids on conflict (id) do update set full_name = excluded.full_name, role = excluded.role;
insert into public.profiles (id, full_name, email, role) select pro, 'Pro Uno', 'p-' || pro || '@example.test', 'professional' from ids on conflict (id) do update set full_name = excluded.full_name, role = excluded.role;
insert into public.professionals (id, profile_id, category_id, whatsapp, slug) select prof_id, pro, 'construccion', '+50687654321', 'pro-' || pro from ids;

do $t$
declare r ids%rowtype; n int; code text; st text; ap timestamptz; notif int;
begin
  select * into r from ids;

  -- 1. Un cliente crea SU perfil de empleador; no puede crear uno a nombre de otro.
  perform pg_temp.como(r.a);
  insert into public.employer_profiles (profile_id, display_name, whatsapp, location_label) values (r.a, 'Taller La Ceiba', '+50688881234', 'Atenas, Alajuela') returning id into r.ep_a;
  code := pg_temp.fallo(format($q$insert into public.employer_profiles (profile_id, display_name) values (%L, 'Suplantacion')$q$, r.b));
  assert code = '42501', 'otro usuario no debe crear un perfil de empleador ajeno: ' || coalesce(code, 'sin error');
  -- El WhatsApp no se lee desde el cliente de la base.
  code := pg_temp.fallo('select whatsapp from public.employer_profiles');
  assert code = '42501', 'whatsapp no debe ser legible: ' || coalesce(code, 'sin error');
  select count(*) into n from public.my_employer_profile() where whatsapp = '+50688881234';
  assert n = 1, 'my_employer_profile devuelve el WhatsApp del dueño';

  -- 2. El empleo del cliente nace en revision y no se puede publicar a si mismo.
  insert into public.job_posts (id, employer_profile_id, title, description, employment_type, workplace_type, location_label, status)
    values (r.job_a, r.ep_a, 'Mecanico automotriz', 'Se busca mecanico con experiencia en mantenimiento general y diagnostico.', 'full_time', 'onsite', 'Atenas, Alajuela', 'pending_review');
  code := pg_temp.fallo(format($q$insert into public.job_posts (employer_profile_id, title, description, employment_type, workplace_type, location_label, status) values (%L, 'Directo', 'Descripcion suficientemente larga para pasar la validacion.', 'full_time', 'onsite', 'Atenas', 'published')$q$, r.ep_a));
  assert code = '42501', 'un cliente no inserta empleos publicados: ' || coalesce(code, 'sin error');
  code := pg_temp.fallo(format($q$update public.job_posts set status = 'published' where id = %L$q$, r.job_a));
  assert code = '42501', 'un cliente no se publica solo: ' || coalesce(code, 'sin error');
  code := pg_temp.fallo(format($q$insert into public.job_posts (employer_id, employer_profile_id, title, description, employment_type, workplace_type, location_label, status) values (%L, %L, 'Doble', 'Descripcion suficientemente larga para pasar la validacion.', 'full_time', 'onsite', 'Atenas', 'pending_review')$q$, r.prof_id, r.ep_a));
  assert code is not null, 'employer_id y employer_profile_id a la vez deben fallar';
  perform pg_temp.como_anon();
  select count(*) into n from public.job_posts where id = r.job_a;
  assert n = 0, 'un empleo en revision no es publico';
  select count(*) into n from public.employer_profiles where id = r.ep_a;
  assert n = 0, 'el perfil de empleador sin empleo publicado no es publico';

  -- 3. Otro cliente no ve ni edita lo ajeno.
  perform pg_temp.como(r.b);
  select count(*) into n from public.job_posts where id = r.job_a;
  assert n = 0, 'B no ve el empleo en revision de A';
  with u as (update public.job_posts set title = 'Hackeado' where id = r.job_a returning 1) select count(*) into n from u;
  assert n = 0, 'B no edita el empleo de A';
  with d as (delete from public.job_posts where id = r.job_a returning 1) select count(*) into n from d;
  assert n = 0, 'B no borra el empleo de A';
  select count(*) into n from public.my_employer_profile();
  assert n = 0, 'B no tiene perfil de empleador';

  -- 4. El administrador (sin sesion) aprueba: ahora es publico y el dueño lo pausa y lo vuelve a publicar.
  perform pg_temp.servicio();
  update public.job_posts set status = 'published', approved_at = now() where id = r.job_a;
  perform pg_temp.como_anon();
  select count(*) into n from public.job_posts where id = r.job_a and status = 'published';
  assert n = 1, 'un empleo aprobado es publico';
  select count(*) into n from public.employer_profiles where id = r.ep_a;
  assert n = 1, 'el nombre del empleador es publico mientras tenga un empleo publicado';
  code := pg_temp.fallo('select whatsapp from public.employer_profiles');
  assert code = '42501', 'whatsapp sigue privado para anonimos';
  perform pg_temp.como(r.a);
  update public.job_posts set status = 'paused' where id = r.job_a;
  update public.job_posts set status = 'published' where id = r.job_a;
  select status into st from public.job_posts where id = r.job_a;
  assert st = 'published', 'volver a publicar un empleo aprobado sin cambios';
  -- Editar el texto de un empleo publicado lo devuelve a revision.
  update public.job_posts set description = 'Texto nuevo del empleo que ahora necesita otra revision del equipo.', status = 'published' where id = r.job_a;
  select status into st from public.job_posts where id = r.job_a;
  assert st = 'pending_review', 'cambiar el texto vuelve a revision, quedo: ' || st;
  -- Pausar, editar y volver a publicar (y editar, pausar, publicar) tampoco salta la revision.
  perform pg_temp.servicio();
  update public.job_posts set status = 'published', approved_at = now() where id = r.job_a;
  perform pg_temp.como(r.a);
  update public.job_posts set status = 'paused' where id = r.job_a;
  update public.job_posts set title = 'Titulo cambiado en pausa' where id = r.job_a;
  select approved_at into ap from public.job_posts where id = r.job_a;
  assert ap is null, 'editar en pausa borra la aprobacion';
  code := pg_temp.fallo(format($q$update public.job_posts set status = 'published' where id = %L$q$, r.job_a));
  assert code = '42501', 'pausar, editar y publicar no salta la revision: ' || coalesce(code, 'sin error');
  perform pg_temp.servicio();
  update public.job_posts set status = 'published', approved_at = now() where id = r.job_a;
  perform pg_temp.como(r.a);
  update public.job_posts set title = 'Otro titulo' where id = r.job_a;
  update public.job_posts set status = 'paused' where id = r.job_a;
  code := pg_temp.fallo(format($q$update public.job_posts set status = 'published' where id = %L$q$, r.job_a));
  assert code = '42501', 'editar, pausar y publicar no salta la revision: ' || coalesce(code, 'sin error');
  update public.job_posts set approved_at = now() where id = r.job_a;
  select approved_at into ap from public.job_posts where id = r.job_a;
  assert ap is null, 'el cliente no se aprueba a si mismo';
  code := pg_temp.fallo(format($q$update public.job_posts set status = 'published' where id = %L$q$, r.job_a));
  assert code = '42501', 'en revision no se publica a si mismo';

  -- 5. Postulaciones: el dueño cliente las ve; un tercero no; y recibe el aviso.
  perform pg_temp.servicio();
  insert into public.job_applications (job_id, applicant_id, status, cv_source, cv_snapshot) values (r.job_a, r.b, 'submitted', 'builder', '{"x":1}'::jsonb);
  perform pg_temp.como(r.a);
  select count(*) into n from public.job_applications where job_id = r.job_a;
  assert n = 1, 'el empleador cliente ve las postulaciones de su empleo';
  perform pg_temp.como(r.pro);
  select count(*) into n from public.job_applications where job_id = r.job_a;
  assert n = 0, 'un profesional ajeno no ve las postulaciones';
  perform pg_temp.servicio();
  select count(*) into notif from public.notifications where user_id = r.a and type = 'job_application' and (data->>'link') like '%/empleos/mis-empleos?job=%';
  assert notif = 1, 'el dueño cliente recibe el aviso de postulacion con enlace a Mis empleos, hay ' || notif;

  -- 6. Un profesional verificado sigue publicando directo, con employer_id.
  perform pg_temp.como(r.pro);
  insert into public.job_posts (id, employer_id, title, description, employment_type, workplace_type, location_label, status)
    values (r.job_pro, r.prof_id, 'Ayudante de taller', 'Ayudante para taller de enderezado y pintura, con ganas de aprender.', 'full_time', 'onsite', 'Atenas, Alajuela', 'published');
  perform pg_temp.como_anon();
  select count(*) into n from public.job_posts where id = r.job_pro and status = 'published';
  assert n = 1, 'el empleo de un profesional sigue siendo publico al instante';

  -- 7. Un cliente no se vuelve profesional ni aparece en el directorio.
  perform pg_temp.servicio();
  select count(*) into n from public.professionals where profile_id in (r.a, r.b);
  assert n = 0, 'los clientes no tienen fila en professionals';


  -- 8. Lo que hace «Pasar a empleo» con un dueño cliente (llave de servicio):
  --    perfil de empleador a partir de la solicitud (idempotente) y empleo en revision o aprobado.
  perform pg_temp.servicio();
  insert into public.employer_profiles (profile_id, display_name, whatsapp, location_label) values (r.b, 'Cliente B', '+50670001111', 'Atenas, Alajuela')
    on conflict (profile_id) do update set display_name = excluded.display_name;
  insert into public.employer_profiles (profile_id, display_name, whatsapp, location_label) values (r.b, 'Cliente B', '+50670001111', 'Atenas, Alajuela')
    on conflict (profile_id) do update set display_name = excluded.display_name;
  select count(*) into n from public.employer_profiles where profile_id = r.b;
  assert n = 1, 'el perfil de empleador se crea una sola vez';
  insert into public.job_posts (employer_profile_id, title, description, employment_type, workplace_type, location_label, status)
    select id, 'Encargado de estructuras', 'Buscamos encargado de estructuras con experiencia en obra gris y acabados.', 'full_time', 'onsite', 'Atenas, Alajuela', 'pending_review' from public.employer_profiles where profile_id = r.b;
  select count(*) into n from public.job_posts j join public.employer_profiles e on e.id = j.employer_profile_id where e.profile_id = r.b and j.status = 'pending_review' and j.approved_at is null;
  assert n = 1, 'convertir con dueño cliente deja el empleo en revision';
  insert into public.job_posts (employer_profile_id, title, description, employment_type, workplace_type, location_label, status, approved_at, approved_by)
    select id, 'Auxiliar contable', 'Buscamos auxiliar contable con conocimientos de facturacion electronica.', 'full_time', 'onsite', 'Atenas, Alajuela', 'published', now(), r.pro from public.employer_profiles where profile_id = r.b;
  perform pg_temp.como_anon();
  select count(*) into n from public.job_posts where title = 'Auxiliar contable' and status = 'published';
  assert n = 1, 'convertir y publicar deja el empleo aprobado y publico';
  select count(*) into n from public.job_posts where title = 'Encargado de estructuras';
  assert n = 0, 'el empleo en revision no es publico';

  raise notice 'verify-empleos-clientes: todo en orden';
end
$t$;
rollback;
