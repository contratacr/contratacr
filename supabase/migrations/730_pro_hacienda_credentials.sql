-- 730: credenciales de Hacienda por negocio (2026-12-10).
--
-- Decisión del dueño: ContrataCR Pro envía los comprobantes electrónicos DIRECTO a Hacienda (sin GTI), a nombre de cada
-- negocio, con el usuario y la contraseña de la API del ATV y la llave criptográfica (.p12 + PIN) de ESE negocio. Antes
-- el servidor leía un solo emisor de variables de entorno y un archivo .p12 del disco (imposible en Cloudflare Workers).
--
-- * pro_hacienda_credentials: una fila por dueño de la empresa Pro (owner_id, la misma llave de pro_einvoice_*) y
--   ambiente ('sandbox' | 'production'). Contraseña, .p12 y PIN se guardan CIFRADOS por la API (AES-256-GCM con
--   PRO_HACIENDA_CREDENTIALS_KEY, solo en el servidor); la base nunca ve los valores. Sobre: v1.<iv>.<cifrado>, y el
--   check de formato impide que un valor en claro llegue a estas columnas. El usuario del ATV queda en claro (no es
--   secreto y sirve para soporte), pero ninguna lectura de estado lo devuelve.
-- * Cédula, sujeto y vencimiento del certificado se leen al subir la llave, solo para mostrarlos.
-- * Seguridad como los vecinos: RLS sin políticas, sin permisos para anon/authenticated, funciones security invoker
--   con search_path fijo y EXECUTE solo para service_role. Dos lecturas separadas: el estado (sin secretos, para la
--   pantalla) y los sobres cifrados (solo para el firmador del servidor).
-- * No se guardan recibos ni hashes de la entrada: un hash de un PIN corto se puede adivinar. Guardar reemplaza la fila
--   del ambiente (idempotente por naturaleza) y borrar es idempotente.
-- Todo es aditivo e idempotente.

begin;
create table if not exists public.pro_hacienda_credentials(
 owner_id uuid not null references public.profiles(id) on delete cascade,
 environment text not null check(environment in('sandbox','production')),
 atv_username text not null check(char_length(atv_username) between 3 and 200),
 password_enc text not null check(password_enc ~ '^v1\.[A-Za-z0-9_-]{16}\.[A-Za-z0-9_-]{22,}$' and char_length(password_enc)<=2000),
 p12_enc text not null check(p12_enc ~ '^v1\.[A-Za-z0-9_-]{16}\.[A-Za-z0-9_-]{22,}$' and char_length(p12_enc)<=100000),
 pin_enc text not null check(pin_enc ~ '^v1\.[A-Za-z0-9_-]{16}\.[A-Za-z0-9_-]{22,}$' and char_length(pin_enc)<=2000),
 certificate_subject text not null default '' check(char_length(certificate_subject)<=1000),
 certificate_id_number text not null default '' check(certificate_id_number ~ '^([0-9]{9,12})?$'),
 certificate_expires_at timestamptz,
 created_at timestamptz not null default now(),
 updated_at timestamptz not null default now(),
 updated_by uuid not null,
 primary key(owner_id,environment)
);
alter table public.pro_hacienda_credentials enable row level security;
revoke all on table public.pro_hacienda_credentials from public,anon,authenticated;
grant select,insert,update,delete on table public.pro_hacienda_credentials to service_role;

-- Estado para la pantalla: nunca usuario, contraseña, .p12 ni PIN.
create or replace function public.pro_hacienda_credentials_status(p_actor uuid) returns jsonb
language plpgsql stable security invoker set search_path=public,pg_temp as $$
begin
 if not public.pro_private_work_tools_enabled(p_actor) then raise exception 'Forbidden' using errcode='42501';end if;
 return coalesce((select jsonb_agg(jsonb_build_object('environment',c.environment,'certificateIdNumber',c.certificate_id_number,'certificateSubject',c.certificate_subject,
  'certificateExpiresAt',c.certificate_expires_at,'createdAt',c.created_at,'updatedAt',c.updated_at) order by c.environment)
  from public.pro_hacienda_credentials c where c.owner_id=p_actor),'[]'::jsonb);
end $$;

-- Guardar o reemplazar las credenciales de un ambiente (los sobres ya vienen cifrados por la API).
create or replace function public.pro_hacienda_credentials_save(p_actor uuid,p_by uuid,p_input jsonb) returns jsonb
language plpgsql security invoker set search_path=public,pg_temp as $$
declare env text:=p_input->>'environment';expires timestamptz;
begin
 if not public.pro_private_work_tools_enabled(p_actor) then raise exception 'Forbidden' using errcode='42501';end if;
 if p_by is null or jsonb_typeof(p_input)<>'object' or env not in('sandbox','production') then raise exception 'Invalid credentials' using errcode='22023';end if;
 begin expires:=nullif(p_input->>'certificateExpiresAt','')::timestamptz;exception when others then raise exception 'Invalid expiry' using errcode='22023';end;
 insert into public.pro_hacienda_credentials(owner_id,environment,atv_username,password_enc,p12_enc,pin_enc,certificate_subject,certificate_id_number,certificate_expires_at,updated_by)
 values(p_actor,env,p_input->>'username',p_input->>'passwordEnc',p_input->>'p12Enc',p_input->>'pinEnc',coalesce(p_input->>'certificateSubject',''),coalesce(p_input->>'certificateIdNumber',''),expires,p_by)
 on conflict(owner_id,environment) do update set atv_username=excluded.atv_username,password_enc=excluded.password_enc,p12_enc=excluded.p12_enc,pin_enc=excluded.pin_enc,
  certificate_subject=excluded.certificate_subject,certificate_id_number=excluded.certificate_id_number,certificate_expires_at=excluded.certificate_expires_at,updated_at=now(),updated_by=excluded.updated_by;
 return public.pro_hacienda_credentials_status(p_actor);
end $$;

create or replace function public.pro_hacienda_credentials_delete(p_actor uuid,p_environment text) returns jsonb
language plpgsql security invoker set search_path=public,pg_temp as $$
begin
 if not public.pro_private_work_tools_enabled(p_actor) then raise exception 'Forbidden' using errcode='42501';end if;
 if p_environment not in('sandbox','production') then raise exception 'Invalid environment' using errcode='22023';end if;
 delete from public.pro_hacienda_credentials where owner_id=p_actor and environment=p_environment;
 return public.pro_hacienda_credentials_status(p_actor);
end $$;

-- Sobres cifrados para el firmador y el cliente del ATV del servidor (descifra la API con la llave del servidor).
create or replace function public.pro_hacienda_credentials_secret(p_actor uuid,p_environment text) returns jsonb
language plpgsql stable security invoker set search_path=public,pg_temp as $$
begin
 if not public.pro_private_work_tools_enabled(p_actor) then raise exception 'Forbidden' using errcode='42501';end if;
 if p_environment not in('sandbox','production') then raise exception 'Invalid environment' using errcode='22023';end if;
 return (select jsonb_build_object('username',c.atv_username,'passwordEnc',c.password_enc,'p12Enc',c.p12_enc,'pinEnc',c.pin_enc,'certificateExpiresAt',c.certificate_expires_at)
  from public.pro_hacienda_credentials c where c.owner_id=p_actor and c.environment=p_environment);
end $$;

revoke all on function public.pro_hacienda_credentials_status(uuid),public.pro_hacienda_credentials_save(uuid,uuid,jsonb),public.pro_hacienda_credentials_delete(uuid,text),public.pro_hacienda_credentials_secret(uuid,text) from public,anon,authenticated;
grant execute on function public.pro_hacienda_credentials_status(uuid),public.pro_hacienda_credentials_save(uuid,uuid,jsonb),public.pro_hacienda_credentials_delete(uuid,text),public.pro_hacienda_credentials_secret(uuid,text) to service_role;
notify pgrst,'reload schema';
commit;
