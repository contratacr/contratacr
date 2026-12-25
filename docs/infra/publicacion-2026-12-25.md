# Publicar a producción: código nuevo y migraciones 808 a 844

Fecha: 2026-12-25. Ensayado en una base local con las migraciones de producción (hasta la 801, más la 806 y la 807), 20 000 negocios y cientos de miles de filas, con la misma CLI del workflow. **Nada aplicado en producción todavía.**

**Resumen:** el código va primero y las 37 migraciones después. Juntas tardan 2 segundos en local. No se crea ninguna variable: todo lo de D1 y Durable Objects queda apagado. La 802 no entra hoy.

## 1. Antes

1. **Hora:** cuando no haya otro trabajo largo sobre la base. El respaldo diario corre a las 2:10; terminar antes. Evitar los minutos 0, 10, 20..., cuando salen correos y push.
2. **Respaldo.** Esperar a que termine en verde antes de seguir: mientras corre, detiene a las migraciones.
   ```
   gh workflow run supabase-backup.yml --ref main -f target=production
   ```
3. **Variables.** Las dos listas, la de `production` y la del repositorio (que también cuenta para producción), no deben traer con valor `1` ninguna de las que el código nuevo agrega: `*_D1_SYNC`, `*_D1_READ` y `*_D1_WRITE` de las áreas, `USAGE_EVENTS_D1_WRITE`, `PUSH_COLA_DO` y `NO_RESPONSE_RULES`. Las que ya estaban encendidas (`PROFESSIONALS_D1_*`, `DIRECTORY_D1_*`) se quedan igual.
   ```
   gh variable list --env production
   gh variable list
   ```
4. Anotar la versión actual de los tres Workers (Cloudflare → *Deployments*) para poder volver.

## 2. Publicar

1. **Código.** Llevar `test` a `main` por avance directo y esperar el despliegue en verde. "Migrations drift" sale en rojo hasta el paso 4: es lo esperado.
   *Comprobar:* portada, un negocio, un perfil, entrar con una cuenta propia, enviar un mensaje y abrir un caso de soporte. Mientras faltan las migraciones funciona como hoy.
2. **Ver que nada largo esté corriendo** (Supabase → *SQL Editor*). `largas` debe dar 0; si no, esperar.
   ```
   select count(*) filter(where xact_start<now()-interval '5 seconds') largas from pg_stat_activity where pid<>pg_backend_pid() and datname=current_database();
   ```
3. **La 842, primero y a mano:** pegar entero `supabase/migrations/842_conflict_code.sql` en el *SQL Editor*. No toca tablas, tarda menos de un segundo y se puede repetir. Con ella antes, las demás no se cruzan con llamadas que se repiten. **Solo con el paso 1 ya en línea.**
   *Comprobar:* da 0.
   ```
   select count(*) from pg_proc where pronamespace='public'::regnamespace and prosrc like '%''40001''%';
   ```
4. **Todas, por el workflow.** Primero en seco: tiene que listar 37, de la 808 a la 844, sin la 802. La 842 vuelve a salir en la lista; está bien.
   ```
   gh workflow run supabase-migrations.yml --ref main -f target=production -f dry_run=true
   gh workflow run supabase-migrations.yml --ref main -f target=production -f dry_run=false
   ```
   **Si termina en `lock timeout` o `deadlock detected`:** no es un daño. Esa migración no dejó nada a medias y las anteriores quedaron. Repetir el paso 2 y la misma corrida: sigue donde quedó. Con otro error, parar y ver la sección 5.
5. *Comprobar:*
   ```
   select count(*) from supabase_migrations.schema_migrations where version in(select g::text from generate_series(808,844) g);  -- 37
   select count(*) from pg_proc where pronamespace='public'::regnamespace and prosrc like '%''40001''%';                          -- 0
   select (select count(*) from area_sync_log) cola,(select count(*) from area_sync_state where read_at is not null) lectores,(select count(*) from dir_account_leftovers) restos;  -- 0, 0, 0
   ```
   Repetir las pruebas del paso 1, y abrir "Migrations drift" a mano: verde en producción.
6. **A la mañana siguiente:** la última consulta otra vez, con los mismos ceros. Si `cola` crece, alguien encendió una copia: revisar las variables.

## 3. Medido

| | |
|---|---|
| Cada migración, sola | 3 a 31 ms; la 827, 65 ms; la 842, 160 ms (338 funciones) |
| Las 37 con la CLI, con 8 o 16 clientes pidiendo sin parar | 2 a 3 s |
| Pedidos mientras tanto | la mayoría de las corridas, ninguno pasó de 1 s; la peor, 1,7 s |
| Corridas con esa carga que se detuvieron por un cruce y siguieron al repetir | 2 de 9 (la 815 y la 819) |
| Pedidos de personas rechazados en esas 9 corridas | 1: un mensaje, por un cruce; hubo que enviarlo otra vez |
| Con una lectura larga abierta sobre las cuentas y los negocios | la migración espera 5 s y se detiene; los pedidos esperan con ella hasta 5 s |

- **Detienen por un momento también las lecturas** (`ACCESS EXCLUSIVE`): la 811, 815, 817 y 819 en `profiles`; la 810 y la 812 en `dir_places`; la 813 en las fotos y los encargados; la 815 en reservas y recibos; la 819 en historiales y reportes; la 830 en precios. Son milisegundos si nadie tiene una lectura larga: por eso el paso 2.
- **Índices sin `CONCURRENTLY`:** la 814 (`dir_place_actions`, 60 000 filas) y la 825 (seguimientos). Detienen solo las escrituras de esa tabla, y tardaron milisegundos.
- Las demás solo detienen escrituras mientras crean sus disparadores. La única que cambia filas de personas es la 827 (dos cantones repetidos); la 811 cierra las listas de cuentas que ya no existen.

## 4. Qué funciona en cada combinación

| | Resultado |
|---|---|
| Código nuevo, base vieja | Mensajes, soporte, visitas, negocios y borrar una cuenta funcionan por el camino de antes. Lo que aún no hay: un reintento de un mensaje o un caso puede guardarse dos veces, como hoy |
| Código nuevo, base nueva | Lo mismo, y el reintento se guarda una vez |
| Código viejo, base nueva | Mensajes, visitas, negocios y borrar una cuenta. Un choque de ediciones contesta al instante, pero como error general y no "recargue" |

**Apagado sin variables:** sin lector, los disparadores de las copias no escriben (`area_sync_log` siguió en 0 con toda la carga). Ninguna migración agrega tareas programadas ni llama al sitio. `direct_message_sends` y `support_sends` sí se llenan con el uso: guardan la llave de cada envío, y cada envío nuevo borra hasta 20 de más de dos días.

**Borrar una cuenta (815, 817, 819, 830):** comparada la base entera antes y después con una persona cliente, una profesional con negocio y una con negocio compartido. Solo cambió lo que declara `cuenta-eliminada.md`; el negocio compartido siguió con la otra persona.

## 5. Volver atrás

| Dónde | Cómo |
|---|---|
| Tras el paso 1 | Cloudflare → los tres Workers → *Rollback*. La base no cambió |
| Tras el 3 o el 4, falla el código | Lo mismo. **No hace falta regresar la base** |
| Falla una migración | Los archivos de `docs/infra/rollback`, de la 844 hacia atrás hasta la que falla, en el *SQL Editor*. La 811 se regresa con la línea de su encabezado. El código nuevo sigue funcionando |
| Volver a aplicarlas | Marcar las regresadas y correr el workflow: `supabase migration repair --status reverted 844 843 ...` |

Ensayado: las 37 regresadas y aplicadas otra vez dejan el mismo esquema. Quedan a propósito reglas más amplias en reservas y reclamos, y dos funciones que nadie usa.

**Ya no vuelve:** lo borrado con una cuenta eliminada después de la 815; el nombre y el enlace de las listas de cuentas que ya no existían (811); qué filas usaban los dos cantones repetidos (827). Para eso está el respaldo. Si ya se borró una cuenta con reservas, la 815 no se puede aplicar otra vez tal cual: iría corregida, con otro número.

## 6. La 802: hoy no

Quita al navegador la lectura directa de una columna de empleos y promociones. Esperaba a que el sitio que nombra sus columnas llevara un día publicado; está en `main` desde la madrugada del 24 de diciembre, así que esa espera ya se cumplió. En local se aplicó después de la 844 y las lecturas con columnas nombradas pasan, pero sobre tablas vacías y sin probar las pantallas de empleos y promociones. No la necesita ninguna otra. Lo siguiente es probarla en test con esas pantallas y publicarla otra noche, sola.

## 7. Sin comprobar

La base alojada (tamaño, red y configuración reales), las consultas largas que haya a esa hora, el despliegue, los archivos en R2, el caso de soporte de Pro que sí se guarda y las pantallas en un navegador. Tampoco se miraron las variables de producción: es el punto 3 de la sección 1.
