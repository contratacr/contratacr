# Precios de la ficha en Cloudflare D1

Fecha: 2026-12-25. Grupo 11 de `resenas-d1.md`, sección 7. **Apagado por defecto** y sin nada aplicado: sin las variables, las pantallas hacen las mismas consultas de antes. Mismo diseño que `areas-d1.md`: Supabase sigue mandando y D1 es una copia para leer.

**Las guías de precios no entran:** `/guias-de-precios` lee archivos del código (`src/lib/price-guides/*.json`), no la base. La tabla `service_price_observations` solo la usa un script de recolección; ninguna página la lee.

## 1. Qué entra

| | |
|---|---|
| Área | `precios`, en la base privada `contratacr-datos(-test)`: `price_items` (los productos), `price_published` (solo los precios publicados) y `price_report_queue` (los reportes de personas que esperan o están publicados, para el equipo). Las dos últimas son vistas de `price_observations` |
| Variables | `PRICES_D1_SYNC` copia, `PRICES_D1_READ` lee (hacen falta las dos; solo `1` enciende). Para leer, también `REVIEWS_D1_SYNC` (lugares) y `BUSINESS_D1_SYNC` (fuentes) |
| SQL | `supabase/migrations/829_price_copies.sql` (después de la 814); reversa en `docs/infra/rollback` |
| D1 | `cloudflare/d1/datos/migrations/0018_prices.sql` |
| Código | `src/lib/directory/d1/prices.ts` (la puerta) y `prices-copy.ts` (las consultas) |

**Lee de la copia:** los precios de la ficha y los nacionales de combustible (`public_price_current`: ficha, `/gasolineras` y `/precios`), los productos del formulario "Reportar un precio" y la cola de precios del panel (`dir_admin_price_queue`).

También contesta si una sección tiene suficientes precios (`price_places_count`) y si algún producto está en dos lugares: si no hay ninguno, el menú se ahorra la consulta más pesada del comparador (`public_price_overview`).

**Escribe:** igual que antes, en Supabase. Reportar un precio y decidir un reporte copian antes de responder. Lo que cargan los importadores llega en la corrida del minuto.

## 2. Qué no se copia

Quién reportó, quién decidió y por qué, la evidencia (solo si hay), los recibos, la referencia interna de un precio que no es oficial, y todo precio rechazado o reemplazado. Para contar "reportes parecidos" va una marca que cambia con cada producto y lugar; no dice quién es y no sale en ninguna respuesta.

## 3. Qué sigue en Supabase, y por qué

| | Motivo |
|---|---|
| Lo que decide un reporte: si el producto existe, se puede publicar y cabe en el tope diario | decide una escritura |
| El comparador (`/precios`: buscar, comparar, historial, lista) y la última palabra sobre si hay algo que comparar | tienen su propia área, que usa esta: `comparador-d1.md` (2026-12-27, apagada) |
| La búsqueda de negocios por precio de un producto | es un filtro de `dir_search` |
| Un lugar que no está o no es público en la copia | se pregunta a Supabase antes de decir que no existe |

## 4. Cuándo contesta la copia

Las reglas de siempre: ella y las de los lugares y las fuentes, completas, de la misma base, con 10 minutos o menos y sin una escritura propia sin copiar. Si no, o si falla, contesta Supabase. Lo vencido se calcula con la hora de la consulta, no con la de la copia.

## 5. Permisos

| Regla | Prueba (`tests/direct-chat/precios-d1.test.mjs`) |
|---|---|
| Lo que espera, se rechazó o se reemplazó no sale en ninguna lectura pública; tampoco un producto retirado o con receta, un precio que aún no rige, ni los de un lugar que no es público | "what is not published or not public…" (apagado y encendido) |
| La lista pública de la copia no contiene lo que espera | "the lists of tables and columns…" |
| La cola y las decisiones, solo administración con segundo factor; para los demás la copia ni se abre | "no queue and no decision…" |
| Quien reporta no ve su reporte publicado ni la cola | "a report waits…" |
| Un precio rechazado sale de la ficha en la misma acción, también si copiar falla | "the queue of the team…", "if copying fails…" |
| Navegador sin acceso a tablas ni funciones | "the browser roles…" |

`/gasolineras` guarda su respuesta 10 minutos, como antes: un cambio nacional puede tardar eso.

## 6. Cuenta eliminada

En la copia no hay cuentas. En Supabase, con la 830 (`supabase/migrations` cuando se aplique; hoy en `supabase/migrations`), al eliminar una cuenta sus reportes y los recibos de esos reportes cambian el identificador por una marca que no es de nadie. El precio, su estado, sus fechas y lo que decidió el equipo no cambian, y no se borra ninguna fila. La marca es una por producto y lugar: dos reportes de la misma persona siguen contando como una sola. La tabla sigue sin aceptar otro cambio (`price_observation_guard`, `price_actions_guard`).

Es una parte más de la 819: si falla, la cuenta se elimina igual y queda en `dir_account_leftovers` para otro intento. Va después de la 819 y la 829; no enciende nada. Reversa: `docs/infra/rollback/830_price_reports_end_with_the_account.sql`, antes que la de la 829.

No toca cuentas eliminadas antes. Cuántas quedan (sin mostrar a nadie), y cómo incluirlas:

```
select count(distinct reporter_id)::int from price_observations o where substr(reporter_id::text,15,1)<>'8' and not exists(select 1 from profiles p where p.id=o.reporter_id);
select count(dir_account_erase_prices(r)) from(select distinct reporter_id r from price_observations o where substr(reporter_id::text,15,1)<>'8' and not exists(select 1 from profiles p where p.id=o.reporter_id)) x;
```

## 7. Encender, en test

1. Los pasos 1 a 4 de `encender-d1-en-test.md`; la base `datos` debe tener la 0018 y Supabase la 829.
2. `PRICES_D1_SYNC=1` (con `REVIEWS_D1_SYNC` y `BUSINESS_D1_SYNC`) y desplegar. Esperar `complete = 1` del área `precios`.
3. `node scripts/data-d1/compare.mjs --project=<ref> --areas=precios` debe dar `0 differences`.
4. `PRICES_D1_READ=1`, desplegar y revisar (`docs/testing-notes.md`).

## 8. Regresar

- Con despliegue: `PRICES_D1_READ=0`.
- De inmediato: `update copy_state set v='apagada' where area='precios' and k='schema'` en D1; vuelve con `v='1'`.
- Quitar el SQL: las dos variables en `0` y desplegado, la reversa de la 829 **antes** que la de la 814.

## 9. Consumo, en la base local

450 productos y 1 200 precios inventados: primera carga en 18 llamadas y 0,77 MB; un minuto sin cambios no agrega preguntas (una sola para las veintidós áreas). Filas leídas en D1: 1 990 una gasolinera con 60 precios propios y los nacionales, 1 239 los nacionales solos (con más de cien vigentes; en la realidad son unos pocos) y 846 la cola.

## 10. Sin comprobar

La 829 en el Postgres alojado, la D1 real, cuántos productos hay y cuánto pesa la primera copia (se copian todos), el orden alfabético exacto frente al de esa base, el tamaño del Worker compilado, navegadores y teléfonos.
