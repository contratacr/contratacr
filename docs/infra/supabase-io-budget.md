# Presupuesto de disco (IO) de Supabase: test y, después, producción

Fecha: 2026-11-29. Proyecto de test `oqheayqqprpciqdvdaqo` (plan gratuito, cómputo Nano). Producción (`kskueodxaksxvjrysouw`) no se tocó.

## 1. Qué pasó

- Supabase avisó «project is depleting its disk IO budget». Desde ~02:30 UTC del 2026-11-29 PostgREST responde 503 `PGRST002` y las consultas vencen.
- El cómputo Nano tiene, según la documentación de Supabase: hasta 0,5 GB de RAM, **5 MB/s y 250 IOPS de base**, y ráfagas de hasta 261 MB/s y 11 800 IOPS mientras dure el «disk IO budget» diario. La página no dice cuánto dura la ráfaga. Gastado el presupuesto, el disco queda en la base (250 IOPS) y todo lo que toca disco se vuelve lento.
- La caída ya estaba contenida por el tope de 5 s y el cortacircuitos (`src/lib/supabase/bounded-fetch.ts`, commits 892aec64e…5a090d30a). Este documento trata de **gastar menos disco**.

## 2. Medición

### 2.1 Qué toca la base de test en vivo (GitHub Actions, 2026-11-28 → 29)

Corridas por flujo (`gh run list`, 200 corridas más recientes):

| Flujo | Corridas | ¿Toca la base de test en vivo? |
|---|---|---|
| Security checks (push a test) | 43 | No (compila sin base). |
| Regression Tests (push a test) | 43 | **No**: levanta un Supabase local (`supabase start` + `db reset`). `admin-moderation-live.spec.ts` corre aquí, contra esa base local. |
| Cloudflare Compatibility (push a test) | 43 | **Sí, poco**: el humo `verify-worker-pages.mjs` abre 8 páginas (`/solicitudes`, `/empleos`, `/promociones`, sus versiones `/en`, `/profesionales`, `/login`) con la configuración de test, y despliega `contratacr-preview`. ~350 renders/día, ninguna sección del directorio. |
| Pro Local Regression (push) | 22 + 3 | No (Supabase local). |
| Lifecycle email coordination (push) | 7 | No (Supabase local). |
| **Supabase migrations (test, manual)** | **12** | **Sí, mucho** (ver abajo). |
| Email/Push/Meta drain, cierre, reseñas, repesca (cron) | ~20 | No: el cron apunta a producción. |
| Migrations drift (cron diario) | 1 | Sí, solo `db push --dry-run` (barato). |

Las cargas masivas del 2026-11-28 (pasos de cada corrida con `gh run view`):

| Hora UTC | Qué corrió |
|---|---|
| 15:17 / 15:19 | `directory_data` simulacro + **aplicado** (`osm-filter-attributes`: 15 200 lugares revisados, **5 456 actualizados**). |
| 17:07 / 17:13 | simulacro + **aplicado** (`osm-import-sections`: 20 408 filas en 5 partes, **≈14 600 lugares nuevos**, 1 221 horarios, 1 142 sitios web, 450 + 126 lugares movidos de sección). |
| 17:22 / 17:25 | simulacro + aplicado otra vez (ya importado; 219 lugares actualizados). |
| 17:34, 22:56 | `pro_demo` (cuenta demo con datos en todas las secciones Pro). |
| 05:39, 22:46 | migraciones aplicadas. |

Cada lugar importado escribe además en `dir_place_history`, `dir_place_actions` y `dir_field_provenance` (en la base local: 114 k, 115 k y 318 k filas para 46 k lugares, es decir ~12 filas de auditoría por lugar), más los índices GIN (`search_tsv`), la columna generada `search_haystack` (544) y luego el autovacuum de todo eso. Es la ráfaga de escritura más grande del día, unas 9 h antes de la caída.

### 2.2 Lo que cuesta leer el directorio (base local, 44 056 lugares publicados, `EXPLAIN (ANALYZE, BUFFERS)`)

| Llamada | Bloques leídos (8 KB) | Archivos temporales (disco) | Tiempo |
|---|---|---|---|
| `dir_search('restaurantes')`, primera página | 40 626 (~330 MB lógicos) | 777 bloques (~6 MB) | 225–480 ms |
| `dir_facets('restaurantes')` | 40 307 | 777 bloques (~6 MB) | 285 ms |
| `dir_search('lugares')` (todas las secciones) | 226 993 (~1,8 GB lógicos) | 4 951 bloques (~40 MB) | 1,3–1,6 s |
| `dir_facets('lugares')` | 226 676 | 6 601 bloques (~52 MB) | 1,3 s |
| `dir_section_filter_stats('restaurantes')` | 3 306 | 0 | 118 ms |
| `dir_place_public(slug)` | 187 | 0 | 1 ms |

- Una búsqueda de sección recorre **todos** los lugares publicados de la sección, con varias búsquedas por fila (horario, fotos, «abierto ahora»). Las lecturas de páginas en memoria no gastan disco, pero los **archivos temporales sí**: `dir_search_candidates` es una función plpgsql que devuelve filas y las guarda en un tuplestore; con `work_mem` 4 MB eso se derrama a disco en cada llamada.
- En `pg_stat_statements` de la base local, la RPC de búsqueda (`p_vertical…`) es la primera por tiempo total (50 663 llamadas, 6 384 s) y por bloques temporales escritos (3,87 M bloques ≈ **30 GB**). Lo mismo se espera en test.
- ¿Quién llama esas búsquedas en cada visita?
  - Cada página de sección: `dir_search` + `dir_facets`, ~12 MB de disco temporal.
  - Portada: `dir_search('restaurantes', 6)`; Top 10 de la app: `dir_search('restaurantes', 10)`.
  - Cada ficha `/negocios/<slug>`: «Lugares similares cerca» es un `dir_search` de toda la sección, ordenado por distancia.
  - «Mis listas»: `dir_search('lugares')`, la más cara de todas.
- Índices: **no falta ninguno** para estos lectores. Cada búsqueda por fila ya tiene su índice: llave de `dir_place_hours (place_id,…)`, `dir_place_media (place_id, sort)`, llave de `dir_reservation_settings`, `dir_places.slug` único y `(vertical_id, status, country_code)`. Un índice parcial `dir_place_media(place_id) where status='active'` se midió y no ahorró nada (40 626 → 40 364). El mapa del sitio (`order by slug`, 1 000 por página) cuesta 13 ms por página.

### 2.3 Escrituras por visita

- **Faro de actividad** (`POST /api/lugar/<slug>/actividad`), antes:
  - el limitador compartido en Postgres (`app_rate_limit_take`, un upsert);
  - la sesión (`auth.getUser`);
  - `dir_place_activity_record`: un insert en `dir_place_activity_seen` y un upsert en `dir_place_activity_daily`.

  Ya agregaba por lugar, día y métrica (migración 580). Lo caro eran las 2–3 escrituras **en cada visita**, incluso repetida.
- **Búsquedas por API** (`/api/directorio/search|facets`): dos escrituras del limitador (por dirección y global por sección) antes de leer.
- **pg_cron**: `pro-identity-quota-prune` corre cada minuto (migración 293; el comentario dice «solo local», pero la migración también lo programa en la base alojada). Son 1 440 corridas al día y una fila en `cron.job_run_details` por corrida. Es poco, pero hay que confirmarlo con el diagnóstico.

### 2.4 Diagnóstico de solo lectura en test (pendiente: la base no contesta todavía)

Flujo «Supabase migrations» con `target=test`, `dry_run=true` e `io_diagnostic=true`. Usa la misma guarda que `directory_data`: destino test, rama test, URL del proyecto de test y `validate-supabase-target`.

- Corre `scripts/ci/supabase-io-diagnostic.sql` con `default_transaction_read_only=on`, `statement_timeout=60s` y `lock_timeout=5s`.
- No reinicia estadísticas ni crea extensiones.
- Saca, en el resumen de la corrida:
  - porcentaje de caché y bytes temporales;
  - tablas por tamaño y por bloques leídos de disco;
  - lecturas secuenciales y escrituras por tabla;
  - índices sin uso;
  - trabajos de pg_cron;
  - `pg_stat_statements` por `shared_blks_read`, por tiempo total, por escrituras/temporales y por llamadas.

Se probó entero contra la base local en modo de solo lectura. Se corrió en test el 2026-11-30 (resultado en 2.5).

### 2.5 Resultado del diagnóstico en test (2026-11-30, corrida [46356183987](https://github.com/contratacr/contratacr/actions/runs/46356183987))

Estadísticas acumuladas desde el 2026-08-25 (no se reiniciaron). PostgreSQL 17.6, `shared_buffers` 224 MB, `work_mem` 2 MB por defecto.

- **Caché:** 100 % de aciertos en la base; casi nada se lee de disco. El IO viene de escrituras y de archivos temporales, no de lecturas.
- **Archivos temporales:** 204 008 archivos, 682 GB en total. Casi todo es `dir_search`: 4 880 llamadas de 1,45 s de media con 655 469 bloques temporales escritos (unos 5 GB), y otras 3 641 llamadas de 1,8 s con 524 320 bloques. Es el mayor gasto. La 597 (aplicada el 2026-11-30) sube `work_mem` a 16 MB solo en `dir_search` y `dir_facets`, y la caché del borde de 3.1 sirve las mismas búsquedas sin tocar la base.
- **Realtime:** la consulta de WAL de Supabase Realtime es la más llamada (3,45 millones de veces, 27 919 s) y una de las que más escriben (`pg_publication_tables`, unos 600 MB de WAL cada una). `realtime.subscription` tiene un millón de altas y bajas. No se cambió aquí: hay que revisar qué tablas están en la publicación `supabase_realtime` y qué pantallas se suscriben (decisión aparte, no del directorio).
- **pg_cron:** `pro-identity-quota-prune` corría cada minuto (1 441 veces al día). Cada corrida escribe en `cron.job_run_details`, que suma 10 540 inserciones y 3 778 s. `pro_identity_quota_take` ya borra lo vencido en cada uso.
- **Índices sin uso (idx_scan = 0):** `dir_places_search` (GIN de `search_tsv`, 3,5 MB) y `dir_place_history_place` (5,2 MB). Se mantienen en cada importación y en cada cambio de un lugar. `dir_field_provenance_pkey` y `dir_place_history_pkey` también salen sin uso, pero son llaves primarias y se quedan.
- **Lecturas secuenciales:** `categories` (205 000 lecturas, 340 filas), `cantones` y `category_groups` son tablas chicas que ya se guardan en caché en la aplicación; `notifications` usa su índice en el camino caliente (0,33 ms por consulta). No hace falta un índice nuevo.
- **Escrituras:** `user_action_audit` (180 MB) e `interaction_events` son las que más crecen después del directorio; las tablas nuevas de la ronda Yelp (`dir_place_activity_*`) están vacías.

### 2.6 Cambios por el diagnóstico (migración 605)

- Se quitó `dir_places_search`, que nadie usa: cada importación o edición de un lugar escribe menos. La 605 quitó también `dir_place_history_place`, y fue un error: la comprobación del correo de confianza en los reclamos (272, `dir_email_change_trusted`) lee `dir_place_history` por lugar y no hay otro índice que sirva. Salía sin uso porque en test casi no hay reclamos. La migración 607 lo repone (**falta aplicarla en test**).
- `pro-identity-quota-prune` pasa de cada minuto a una vez por hora (minuto 17). Son 24 corridas al día en lugar de 1 441.
- Un trabajo diario (03:41) borra de `cron.job_run_details` lo que tenga más de 7 días.
- Pendiente (no es del directorio y necesita decisión): revisar la publicación de Realtime y las suscripciones. Es el mayor consumo que queda en la base.
- Para medir el efecto de la 597 y de la caché del borde, volver a correr el diagnóstico en unos días y comparar los bloques temporales de `dir_search`. Las estadísticas no se reinician desde aquí.

### 2.7 Realtime: solo donde hace falta en vivo y siempre con filtro (2026-11-30, migración 606)

Inventario (`supabase.channel(...)` en `src/`):

| Canal | Tabla y filtro | Pantalla | Visitantes sin sesión |
|---|---|---|---|
| `notifications-<usuario>` (`src/lib/notifications-live.ts`) | `notifications`, `user_id=eq.<usuario>` | campana de la barra (escritorio y teléfono), contador de avisos | no (solo con sesión) |
| `panel-notification-toast-<usuario>` (`notification-live-toast.tsx`) | `notifications`, `user_id` | aviso emergente del panel | no |
| `notifications-list-<usuario>-<instancia>` (`notifications-list.tsx`) | `notifications`, `user_id` | `/notificaciones` y la pestaña del panel | no |
| `direct-chat-<usuario>` (`direct-chat-inbox.tsx`) | `direct_conversations` (`client_id`, `professional_profile_id`) y `direct_messages` **sin filtro** (INSERT y UPDATE) | `/mensajes` | no |
| `use-direct-message-unread.ts` | `direct_conversations` (`client_id`, `professional_profile_id`) | contador de Mensajes de la barra | no |

En la publicación `supabase_realtime` (migraciones 080 y 124) estaban `notifications`, `bookings`, `projects`, `proposals`, `availability_slots`, `direct_conversations` y `direct_messages`. Ninguna pantalla escucha `bookings`, `projects`, `proposals` ni `availability_slots` (esta última tiene 182 000 inserciones), pero Realtime decodificaba cada cambio suyo en el WAL.

Reglas que se aplican desde ahora:
- Tiempo real solo para el chat y la campana, siempre filtrado por persona o por conversación. Nunca en páginas públicas sin sesión: todos los canales exigen un usuario.
- Un solo canal de avisos por persona y pestaña: el aviso emergente y la lista de `/notificaciones` usan el mismo canal que la campana (`suscribirseAAvisos`), en lugar de abrir tres.
- El canal de avisos solo está abierto mientras la pestaña se ve. Al ocultarse se cierra, y al volver se abre y pide la lista una vez (`resync`), así que no se pierde nada.
- El chat escucha `direct_messages` solo de la conversación abierta (`conversation_id=eq.<id>`). Un mensaje en otra conversación llega por su fila de `direct_conversations`, que la entrega mueve con `last_message_at`, y recarga la bandeja.
- La 606 saca de la publicación `bookings`, `projects`, `proposals` y `availability_slots`. Quedan `notifications`, `direct_conversations` y `direct_messages`.
- Si una pantalla nueva necesita datos frescos, usar una lectura al enfocar o al volver a la pestaña, o un sondeo lento, antes que un canal nuevo. Un canal nuevo necesita un filtro por fila y una entrada en esta tabla.

### 2.8 Menos llamadas chicas y catálogo guardado (2026-12-22, sin publicar ni medir)

- **Catálogo de servicios:** la copia en R2 se renueva cada 15 min en lugar de cada 20 s. Un cambio en el panel la publica al instante; si esa publicación falla, se borra la copia y la siguiente visita lee la base. El buscador usa la misma copia.
- **Lista general de profesionales** (portada): una renovación cada 5 min entre todos los centros de datos (`sharedRefresh`), y un despliegue ya no la vacía. La revisión va en la clave: una suspensión la cambia al instante, como antes.
- **Ficha del profesional:** la suspensión y la formación se leen juntas (una llamada menos por visita).
- **Tiempo real** (con `TIEMPO_REAL_*` encendido lo reemplaza `tiempo-real-do.md`): `src/lib/supabase/shared-channel.ts`, un canal por persona y pestaña para avisos y otro para el globo de Mensajes (cada copia del globo abría el suyo). Abierto solo con la pestaña a la vista y tocada en los últimos 10 min; sobrevive al cambio de pantalla. La bandeja de Mensajes cierra el suyo tras 2 min oculta.
- **Sondeo de seguridad:** cada 2 min con el canal abierto; cada 30 s sin él. El globo pide `/api/direct-chat?conteo=1` (una lectura) en vez de la lista entera.
- **Ráfagas:** muchos cambios seguidos se anuncian una vez (`anunciarCambioDeAvisos`).
- **Otros:** «¿tiene la app?» cada 60 s (era 15 s cuando la respuesta es no); la medición de recorrido se envía cada 20 s, a los 20 eventos o al salir (era cada 5 s).
- Los límites de uso no se tocaron.

**Propuesta, sin aplicar: `enforce_session_mfa` más barata con la misma regla.** Corre antes de cada llamada. Hoy la regla es una función SQL, que se vuelve a preparar en cada llamada con sus dos consultas aunque no hagan falta. En plpgsql el plan queda guardado por conexión y se sale antes de consultar tablas cuando no hay persona (visitante o servidor) o la sesión ya tiene doble factor. Las políticas `account_mfa_required` usan la misma función y no cambian.

```sql
begin;
create or replace function public.session_mfa_satisfied()
returns boolean language plpgsql stable security definer
set search_path = ''
as $$
declare v_user uuid := auth.uid();
begin
  if v_user is null then return true; end if;
  if coalesce(auth.jwt()->>'aal', 'aal1') = 'aal2' then return true; end if;
  if exists (select 1 from auth.mfa_factors f
             where f.user_id = v_user and f.factor_type = 'totp' and f.status = 'verified') then return false; end if;
  return not exists (select 1 from public.profiles p
                     where p.id = v_user and p.role = 'admin' and not coalesce(p.is_disabled, false));
end;
$$;
revoke all on function public.session_mfa_satisfied() from public;
grant execute on function public.session_mfa_satisfied() to anon, authenticated, service_role;
commit;
```

Antes de aplicarla: medir las dos en test (`explain analyze` y `pg_stat_statements`) y comparar la respuesta en los siete casos: visitante, servidor, cuenta sin factor, cuenta con factor en aal1 y en aal2, administrador sin factor y administrador desactivado. Los 16 ms pueden venir también de la falta de memoria; eso no se ha comprobado.

## 3. Cambios (todos en `test`)

### 3.1 Menos lecturas

1. **Migración 597** (`597_dir_search_work_mem.sql`): `dir_search` y `dir_facets` con `work_mem = 16MB`, solo en esas dos funciones. Medido: restaurantes pasa de 777 bloques temporales a 0 en las dos. «lugares» necesita más de 32 MB y no se sube más en Nano: va siempre por caché. **Ojo:** `create or replace` de esas funciones borra el ajuste; quien las redefina debe repetir `set work_mem='16MB'`.
2. **Caché de datos en el borde** (`src/lib/edge-cache/public-rpc.ts`):
   - Las RPC públicas del directorio, iguales para todos, se guardan en la Cache API de Cloudflare (`caches.default`).
   - La clave lleva el host de la app, el proyecto de Supabase y los argumentos.
   - Sirve de cuatro formas:
     - fresca, sin tocar la base (HIT);
     - vencida, mientras se renueva una vez en segundo plano (STALE);
     - si la base falla, la última respuesta buena;
     - nunca guarda errores.
   - Dónde se usa:
     - secciones (`dir_search` 60 s, `dir_facets` 120 s);
     - conteo de lugares (120 s);
     - portada y Top 10 de la app (300 s);
     - sugerencias de «Mis listas» (600 s);
     - «Lugares similares cerca» de la ficha (600 s; la clave es la ubicación **del lugar**, nunca la de la persona).
   - Las búsquedas con `lat/lng` de la persona no se comparten y van directo a la base.
   - Fuera del Worker (`next dev`, `next start` del CI) no hay `caches.default` y todo va a la base como antes.
3. **APIs** `/api/directorio/search` y `/facets`:
   - la respuesta en caché se sirve **antes** de los límites, que existen para proteger la base y cada uno es una escritura;
   - cabecera `X-CCR-Edge-Cache: HIT|STALE|MISS|BYPASS`.
4. **Caché de páginas anónimas en el Worker** (`src/lib/edge-cache/page-cache.ts`, conectado en `cloudflare-worker.js`).
   - **Qué páginas:** las secciones (`/restaurantes`, `/en/restaurantes`, `/lugares`…) y las fichas `/negocios/<slug>` (y `/menu`).
   - **Qué peticiones:** solo GET **sin ninguna cookie** y sin `Authorization`. Nunca RSC, prefetch ni server actions.
   - **Clave:** la URL completa más el tipo de navegador que el layout pinta distinto (Android / iOS / otro, y Safari con el aviso de la App Store).
   - **Qué se guarda:** solo un 200 `text/html` sin `Set-Cookie`, y solo si **ninguna llamada a Supabase falló en el aislamiento mientras se armaba** (`bounded-fetch.ts` marca cada falla). Así una caída nunca queda congelada en la caché.
   - **Tiempos:** fresca 60 s («Abierto ahora»), después STALE hasta 10 min con un solo re-render en segundo plano.
   - **Navegador:** recibe la misma `Cache-Control` privada de siempre.
   - Cualquier persona con sesión o con cookies recibe la página en vivo (`BYPASS`).

### 3.2 Menos escrituras

5. **Faro de actividad**, en el Worker:
   - Un dispositivo que ya contó hoy ese lugar y esa métrica recibe `{counted:false}` desde una marca en la Cache API, **sin tocar la base**.
   - Los límites pasan a la Cache API, por dispositivo (30/min) y por dirección (120/min, como antes). Son aproximados y van por centro de datos; la base sigue contando una sola vez por dispositivo, lugar, métrica y día.
   - La sesión se consulta solo si la petición trae la cookie `sb-…-auth-token`.
   - Fuera del Worker sigue el limitador de Postgres de siempre, así que el CI no cambia.
   - Resultado: una visita repetida pasa de 3 escrituras a 0; la primera del día pasa de 3 a 2.
   - **Lotes en el Worker: no.** En el plan gratuito no hay forma segura de juntar contadores entre aislamientos sin Durable Objects (100 000 peticiones/día gratis); eso solo movería el contador de lugar y sumaría riesgo de perder cuentas. La marca de «ya contado» quita la mayoría de las escrituras sin ese riesgo.

### 3.3 CI

6. **No se cambió ninguna compuerta.** La medición muestra que los specs `*-live` y las regresiones de cada push corren contra un Supabase **local**, no contra test. Lo único que toca test en cada push es el humo de 8 páginas de Cloudflare Compatibility, que no incluye el directorio, más el despliegue. Bajar esa compuerta no ahorraría casi nada y debilitaría una revisión exigida (AGENTS.md).
   - Un efecto de los 43 despliegues diarios: cada despliegue vacía las cachés en memoria del aislamiento (catálogo de servicios, filtros de sección). La Cache API **no** se vacía al desplegar, y por eso se eligió.
7. **Regla para cargas masivas** (`directory_data`, `seed_directory`, `pro_demo` con `dry_run=false`): una por día y fuera de horas de uso.
   - Cada carga gasta una buena parte del presupuesto diario de ráfaga: decenas de miles de filas, más auditoría, índices GIN y vacuum.
   - Los simulacros (`dry_run=true`) también leen todo el directorio: no repetirlos sin necesidad.
   - Antes de una carga grande, correr `io_diagnostic` y esperar a que el presupuesto se recupere.

## 4. Límites gratuitos en los que se apoya esto (documentación de Cloudflare y Supabase, leída el 2026-11-29)

- **Workers Free:**
  - 100 000 peticiones/día;
  - 10 ms de CPU por petición;
  - 50 subpeticiones por invocación. Las llamadas a la Cache API (`match`/`put`) **cuentan como subpeticiones**: una página que falla hace como mucho 1 `match`, 1 `put` y sus llamadas a Supabase; una RPC en caché, 1–2.
- **Cache API:** sin costo ni cuota propia; objetos de hasta 512 MB; solo en dominios propios (test.contratacr.com lo es). **No se replica entre centros de datos** (cada centro llena su copia). `cache.match` **no** respeta `stale-while-revalidate` ni `stale-if-error`, por eso se hacen a mano.
- **KV Free:** 100 000 lecturas/día, **1 000 escrituras/día**, 1 GB. No sirve para el faro ni para cachés que cambian cada minuto.
- **R2 Free:** 10 GB-mes, 1 M operaciones clase A y 10 M clase B al mes. Ya lo usa `unstable_cache` de OpenNext; cada fallo de caché ahí es una operación A. Por eso las cachés nuevas usan la Cache API.
- **D1 Free:** 5 M filas leídas/día, 100 000 filas escritas/día, 500 MB por base, 10 bases.
- **Durable Objects Free:** solo con SQLite; 100 000 peticiones/día.
- **Rate Limiting binding:** la página no dice si está en el plan gratuito; es aproximado y va por centro de datos. No se usa.
- **Supabase Nano:** 0,5 GB de RAM; disco base 5 MB/s y 250 IOPS; ráfaga de 261 MB/s y 11 800 IOPS mientras dure el presupuesto.

## 5. Reducción esperada

- **Secciones:**
  - Antes: 2 RPC por visita (~80 k bloques y ~12 MB de disco temporal en restaurantes).
  - Ahora: como mucho 1 `dir_search` por minuto y 1 `dir_facets` cada 2 min por URL y centro de datos, sin archivos temporales gracias a la 597.
  - Con 10 visitas/min a una sección, **−90 % o más** de llamadas y **−100 % del disco temporal**. Las visitas anónimas sin cookies ni siquiera arman la página.
- **Portada y app:** de 1–2 búsquedas por visita a 1 cada 5 min por centro de datos.
- **Fichas:** «Lugares similares», la consulta más cara de la ficha, pasa de 1 por visita a 1 cada 10 min por lugar. Las visitas sin cookies de una ficha ya vista dentro del minuto no tocan la base.
- **Faro:** visitas repetidas de 3 escrituras a 0. Las primeras del día de 3 a 2, y sin limitador en Postgres.
- **APIs de búsqueda:** cada acierto de caché ahorra 2 escrituras del limitador más la RPC.
- **No cambia:** lo que lleva sesión (panel, Pro, mensajes) y las cargas masivas, que hay que espaciar (punto 7). Con poco tráfico, la carga masiva sigue siendo lo que más disco gasta en un día.

## 6. Alternativa evaluada: D1 como réplica de lectura del directorio

| | Caché (elegido) | D1 réplica |
|---|---|---|
| Costo gratuito | Sin cuota (Cache API) | 5 M filas leídas/día y 100 000 escritas/día |
| Lecturas | Un acierto no lee nada | Una búsqueda sin caché recorre la sección: 1 000–8 000 filas (restaurantes ~6 600) y ~42 000 en «lugares». ≈ 750 búsquedas de restaurantes o ≈ 120 de «lugares» al día agotan los 5 M, así que haría falta caché de todos modos. |
| Sincronía | No hace falta | Copiar 42 k lugares + horarios + fotos: una copia completa ya son ~60 k escrituras (más de la mitad del cupo diario); habría que hacer copias incrementales con su propio estado y su reintento. |
| Trabajo | Hecho (≈ 500 líneas) | Portar `dir_search_candidates`/`dir_search`/`dir_facets` (plpgsql, `tsvector`, `jsonb ?|`, normalización, «abierto ahora», orden de `/como-ordenamos`) a SQLite: varias semanas, con riesgo de que el orden público difiera del de Postgres. |
| Riesgo | Datos públicos con hasta 1–10 min de atraso | Dos fuentes de verdad, deriva de datos y de orden |

**Recomendación: caché**, sin D1.
- Revisar después de una semana con el diagnóstico de la sección 2.4.
- D1 solo se justificaría si, con la caché puesta, `dir_search`/`dir_facets` siguen arriba en `shared_blks_read` (lecturas reales de disco) y el tráfico anónimo con cookies (que hoy no se cachea como página) fuera grande.
- Antes que D1, la siguiente palanca barata es una tabla resumen de conteos por sección (para `dir_facets` sin filtros), refrescada por un trabajo programado.

## 7. Cómo comprobar

```sh
# GET (un HEAD usa una página guardada pero no guarda ninguna)
curl -s -o /dev/null -D - https://test.contratacr.com/restaurantes | grep -i x-ccr-edge-cache   # MISS
curl -s -o /dev/null -D - https://test.contratacr.com/restaurantes | grep -i x-ccr-edge-cache   # HIT
curl -s -o /dev/null -D - -H 'Cookie: a=b' https://test.contratacr.com/restaurantes | grep -i x-ccr-edge-cache   # BYPASS
curl -s 'https://test.contratacr.com/api/directorio/search?vertical=restaurantes' -o /dev/null -D - | grep -i x-ccr-edge-cache
```

La lista de QA manual está en `docs/testing-notes.md`, sección «Presupuesto de disco de Supabase».
