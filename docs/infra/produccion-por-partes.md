# Producción por partes

Fecha: 2026-12-27. Ensayado en local. **Nada aplicado en producción.** Es el paso 3 de `salida-de-supabase.md`. **Qué se enciende cada noche, y en qué orden: `encender-en-produccion-por-noches.md`** (2026-12-30): las cuatro primeras no necesitan ninguna de estas partes.

Producción tiene el SQL hasta la 844 y, sueltas, 922, 928, 929, 930 y 940. Lo demás va en seis partes, en este orden y una por noche. Aplicar una parte no enciende nada. La lista vive en `scripts/ci/partes-produccion.json`.

## 1. Las partes

| # | Parte | SQL | Qué cambia para la gente al aplicarla | Tiempo |
|---|---|---|---|---|
| 1 | `visitas` | 924 | nada | 3 ms |
| 2 | `copias` | 845, 847 a 850, 852, 853, 856, 915, 918, 919, 926 | nada | 0,1 s |
| 3 | `avisos` | 857, 902, 903, 923 | nada | 0,1 s |
| 4 | `mensajes` | 854, 907, 908 | nada | 11 ms |
| 5 | `solicitudes` | 855, 858, 859, 900, 901, 904, 925 | **859:** una cuenta suspendida ya no envía ni corrige propuestas, ni se postula | 23 ms |
| 6 | `negocios` | 905, 906, 909 a 914, 916, 917, 920, 921 | **906:** una cuenta suspendida no reseña negocios. **921:** una deshabilitada no marca "Estoy aquí" | 39 ms |

Esperan una decisión: 846 (cuentas) y 851, 892 y 927 (Pro). La 931, la 932 y la 953 (contacto cifrado) son solo de test por ahora. La 933 y la 935 (página para seguir un trabajo) y la 934 (tableros sin lo de una cuenta deshabilitada; solo necesita la 820) van sueltas.

**Cómo se midió:** 60 000 cuentas, 20 000 profesionales, 42 000 negocios, 300 000 avisos y 300 000 conversiones inventadas. El tiempo es dentro de la base; la red se suma.

**Qué bloquean.** Todas esperan un candado 5 segundos como máximo. Mientras corren, unas milésimas:

- Detienen las escrituras, no las lecturas: 845, 848, 850, 853, 856, 857, 907, 913, 914, 915, 918, 919, 923, 925 y 859 (cuentas, profesionales, teléfonos, conversaciones, propuestas, reseñas y negocios, según cuál). La 903 detiene 26 ms las conversiones.
- **También detienen lecturas, entrar a la cuenta y los archivos:** 926 (59 ms), 906, 909, 911 y 912 (2 a 6 ms). Al quitar un disparador, Supabase bloquea además sus propias tablas de cuentas y archivos. Por eso van de noche y sin consultas largas.

**Regreso.** `docs/infra/rollback/`, con los números de la parte de mayor a menor. Ensayado con las seis: después de cada regreso la base queda idéntica a como estaba. No se deshace una parte si otra posterior sigue aplicada, ni si algo suyo está encendido o con cola.

## 2. Aplicar una parte

El workflow aplicaba todo lo pendiente de `main`. Ahora, en producción, pide decir qué parte va y deja fuera las demás; sin decirlo, se detiene.

1. **Respaldo en verde:** `gh workflow run supabase-backup.yml --ref main -f target=production`
2. **Nada largo corriendo** (*SQL Editor*). `largas` tiene que dar 0; si no, esperar.
   ```sql
   select count(*) filter(where xact_start<now()-interval '5 seconds') largas from pg_stat_activity where pid<>pg_backend_pid() and datname=current_database();
   ```
3. **En seco, y leer la lista.** "Now:" tiene que mostrar solo los números de la parte.
   ```
   gh workflow run supabase-migrations.yml --ref main -f target=production -f parte=visitas -f dry_run=true
   ```
4. Lo mismo con `dry_run=false`.
5. Agregar la parte a `aplicadas` en `scripts/ci/partes-produccion.json` y subirlo.

**Si dice `lock timeout` o `deadlock detected`,** esa migración no dejó nada: repetir los pasos 2 y 4, y sigue donde quedó. Con otro error, parar.

Una migración nueva que no está en ninguna parte se aplica con `parte=sueltas`.

**Publicación del 28 de diciembre.** No usar `parte=sueltas`: incluiría la 942, que va después del código.

1. Antes del código: respaldo en verde, ensayo y luego `only=936,937,938,941,950,951`.
2. Publicar el código en todos los Workers.
3. Solo entonces `only=942`. Antes de eso, publicar una solicitud se detendría. Para regresar el código a una versión anterior, primero `docs/infra/rollback/942_requests_by_the_site.sql`.
4. Las reglas de `publication_rules` quedan apagadas; se encienden aparte.

## 3. Primera parte: visitas y teléfonos

Es la más pequeña que sirve. En el ensayo, 17 visitas esperaron en D1 y llegaron a Supabase en 1 viaje, y cinco arranques repetidos de la aplicación pasaron de 2 viajes cada uno a 0. No depende de cuentas, Pro ni datos de contacto. Los teléfonos no llevan SQL.

### Noche 1: dejar todo puesto y comparar

1. **Guardar los números de antes** (*SQL Editor*). `funciones` tiene que dar 2.
   ```sql
   select count(*) funciones from pg_proc where pronamespace='public'::regnamespace and proname in('dir_place_activity_record','dir_listing_activity_record');
   select day,sum(count) visitas from public.dir_place_activity_daily where day>current_date-8 group by day order by day;
   select count(*) filter(where is_active) activos,count(*) filter(where last_seen_at>now()-interval '1 day') de_hoy from public.user_push_tokens;
   ```
2. **SQL:** la sección 2 con `parte=visitas`. Después, esto tiene que dar `1, false, false, true`:
   ```sql
   select count(*),bool_or(has_function_privilege('anon',oid,'execute')),bool_or(has_function_privilege('authenticated',oid,'execute')),bool_or(has_function_privilege('service_role',oid,'execute')) from pg_proc where pronamespace='public'::regnamespace and proname='visits_apply';
   ```
3. **La base D1 `contratacr-datos`.** Ver si existe: `npx wrangler d1 list`. Si no, `npx wrangler d1 create contratacr-datos`. Poner su id en `cloudflare/d1/datos/wrangler.jsonc`, en lugar del que termina en `0002`. Después:
   ```
   npx wrangler d1 migrations list contratacr-datos --remote -c cloudflare/d1/datos/wrangler.jsonc
   npx wrangler d1 migrations apply contratacr-datos --remote -c cloudflare/d1/datos/wrangler.jsonc
   ```
   Entran todas de una vez, hasta la `0073`, y todo queda apagado. **Si la base ya existía y alguna variable `_D1_SYNC` de sus áreas está en `1`, parar:** la `0071` borra copias y va con la 926, que es de la parte 2.
4. **Variables** (sección 5) y desplegar los tres Workers.
5. **Esperar 5 minutos** y ver el estado:
   ```
   npx wrangler d1 execute contratacr-datos --remote -c cloudflare/d1/datos/wrangler.jsonc --command "select k,v from visit_state union all select 'telefonos',v from phone_seen_state"
   ```
   Tiene que decir `ready` 1, `mode` off y `telefonos` off. **Si `ready` sigue en 0, no seguir:** el Worker principal no ve la base o la 924.
6. **Comparar,** con el mismo comando y otra orden. Supabase sigue contando como siempre:
   ```sql
   update visit_state set v='compare' where k='mode'
   ```

### Un día después: revisar

```sql
select k,v from visit_state where k in('same','other','gone','mode','ready');
select count(*) esperando,round((unixepoch()*1000-min(at))/60000.0,1) minutos from visit_queue;
```

| Número | Para seguir | Detiene el paso |
|---|---|---|
| `same` | más de 100 | menos: esperar otro día |
| `other` | 0 | más de 0. Volver a `off` y ver qué negocio cambió de estado ese rato |
| `gone` | menos del 1 % de `same` | 1 % o más |
| `minutos` | hasta 12, o vacío | más de 15: el cron no está enviando |

### Noche 2: encender las visitas

```sql
update visit_state set v='on' where k='mode'
```

A los 15 minutos, `minutos` sigue en 12 o menos. Al otro día, repetir la consulta de visitas por día de la noche 1. **Volver a `off` si** `minutos` pasa de 15, si en los registros sale `[visits] waiting for more than an hour`, o si las visitas del día bajan de la mitad de las del mismo día de la semana anterior.

### Noche 3: teléfonos una vez al día

```sql
update phone_seen_state set v='on' where k='scope'
```

1. Abrir la aplicación dos veces en un teléfono propio: `last_seen_at` solo cambia con la primera.
2. Cerrar sesión, entrar de nuevo y mandarse un mensaje desde otra cuenta. **Si el aviso no llega, volver a `off`.**
3. Al otro día, comparar `activos` y `de_hoy` con los de la noche 1. **Volver a `off` si** alguno baja más de 10 %.

### Regresar

1. **De inmediato, sin desplegar:**
   ```sql
   update visit_state set v='off' where k='mode';
   update phone_seen_state set v='off' where k='scope';
   ```
   Lo que esperaba sale en uno o dos minutos: `select count(*) from visit_queue` tiene que dar 0. No se pierde ninguna visita.
2. **Quitar la parte,** solo con la cola en 0: `VISITS_D1_WRITE=0` y `PHONE_SEEN_D1=0`, desplegar, y `docs/infra/rollback/924_visits_in_groups.sql` en el *SQL Editor*. Después, `npx supabase migration repair --status reverted 924` con la conexión de producción. Las tablas de D1 pueden quedarse.

**Queda para después:** `profiles` en `on` (visitas a profesionales sin preguntar antes) necesita `USAGE_EVENTS_D1_WRITE`.

## 4. Ensayarlo otra vez

```
node scripts/cambio/primera-parte.mjs
```

Copia la base local, la regresa a lo que tiene producción, y ahí prueba el sitio de hoy, aplica, compara, enciende, corta Supabase, regresa y comprueba que la base quedó igual. Tarda minuto y medio y borra lo que crea. Si a esta copia del repositorio le falta el archivo de alguna suelta, `--sueltas=<carpeta>`.

## 5. Variables de producción

| Momento | Variable del ambiente `production` | Valor |
|---|---|---|
| Parte 1, noche 1 | `DATA_D1_DATABASE_ID` | el id de `contratacr-datos` |
| Parte 1, noche 1 | `D1_SWITCHES` | `VISITS_D1_WRITE=1 PHONE_SEEN_D1=1` |
| Parte 2 | dentro de `D1_SWITCHES` | las `_D1_SYNC` y después las `_D1_READ`, una fila a la vez (`encender-d1-en-test.md`, sección 5) |
| Parte 3 | dentro de `D1_SWITCHES` | `NOTICES_D1_WRITE=1`, `CRON_ONE_QUESTION=1`, `PUSH_COLA_DO=1`; `NOTICES_FROM_SITE` va aparte |
| Parte 4 | propias | `MENSAJES_DO=1`; después `MENSAJES_DO_READ` y `MENSAJES_DO_WRITE` |
| Parte 5 | dentro de `D1_SWITCHES` | `REQUESTS_D1_WRITE=1`, `JOBS_D1_WRITE=1` |
| Parte 6 | dentro de `D1_SWITCHES` | `REVIEW_VOTES_D1_WRITE=1`, `PLACE_D1_WRITE=1`, `QUESTIONS_D1_WRITE=1` |

`D1_SWITCHES` se escribe completa cada vez: lo que no se repite, se apaga. Un interruptor que termina en `_WRITE` no se borra: se pone en `0`, para que salga lo que tenga en cola. Un nombre mal escrito detiene el despliegue.

**¿Caben?** Sí. Cloudflare acepta 128 valores por Worker, secretos incluidos. Según el repositorio, con todo encendido son 62 como mucho: 40 secretos, 18 variables y 4 que pone el despliegue. Todos los interruptores de estas copias cuentan como uno solo. La parte 1 suma **un valor** por Worker. Los secretos puestos a mano no se ven en el repositorio; antes de la noche 1:

```
npx wrangler secret list --name contratacr | grep -c '"name"'
gh variable list --env production --limit 100 | wc -l
```

La primera tiene que dar 100 o menos (igual en `contratacr-pro` y `contratacr-aux`). La segunda, 98 o menos: GitHub guarda 100 por ambiente y la parte 1 agrega dos.

## 6. El control

`tests/ci/partes-de-produccion.test.mjs` falla si una migración necesita otra que producción todavía no tendría: por lo que dice su encabezado ("Needs 855"), porque usa una función, tabla o vista creada en ella, o porque las dos definen la misma función. Una migración nueva se compara contra lo que producción tiene hoy.

**No ve** columnas agregadas, disparadores, ni nombres armados dentro de un texto. Para eso está el ensayo.

## 7. Sin comprobar

Las bases alojadas y sus tamaños, el workflow corriendo en GitHub, un teléfono de verdad y un día de uso real. El comando del workflow sí se probó contra una base local: con 43 pendientes, aplicó solo la 924.
