# Comparador de precios en Cloudflare D1

Fecha: 2026-12-27. Punto 5 de `salida-de-supabase.md`, sección 10. **Apagado** (`COMPARE_D1_SYNC`, `COMPARE_D1_READ` y `scope`) y nada aplicado. SQL 919, D1 0064. Área `comparador`. Supabase sigue mandando y completo; D1 es una copia para leer.

## 1. Qué se usa de verdad (revisado en el código, no en el tráfico)

| Precios | Quién los lee | Dónde están |
|---|---|---|
| Gasolineras y precios de una ficha | `/gasolineras`, `/precios`, la ficha, la cola del panel | ya tenían copia: `precios` (`precios-d1.md`) |
| Menús | la ficha y Mi negocio | ya tenían copia: `ficha` (`menu-primero-d1.md`) |
| Guías de precios de servicios | `/guias-de-precios`, asistente | archivos del código; no usan base |
| **Comparador** | `/precios` (portada, categoría, búsqueda, producto, "Mi lista"), el asistente cuando le preguntan un precio, y **el menú de todas las páginas**, que cada 10 minutos pregunta si hay algo que comparar | **esta copia** |

La carga de precios de supermercados se detuvo el 16 de diciembre: los precios de tiendas tienen más de 3 días y ya no se muestran. Las páginas y las preguntas a la base, en cambio, siguen.

De las 9 tablas sin copia:

| Tabla | Se muda | Por qué |
|---|---|---|
| `price_catalog`, `price_stores`, `price_offers_current` | sí | las leen `/precios`, el menú y el asistente |
| `price_item_groups` | no | ningún código la lee |
| `price_import_batches`, `price_import_rows` | no | solo dicen de qué archivo oficial salió un precio, y no se ha importado ninguno. Si aparece uno, ese producto lo contesta Supabase |
| `price_actions`, `price_moderation_events`, `price_staleness_rules` | no | recibos, decisiones y reglas de la escritura, que sigue en Supabase; llevan quién hizo cada cosa |

Tampoco `service_price_observations`: solo la usa un guion de recolección. Se agrega `price_replaced`, una vista con los precios de un lugar que otro reemplazó: el historial de 90 días los necesita.

**Sigue en Supabase:** cargar precios, reportar y decidir; y "Precio de un producto" en farmacias y supermercados, que es un filtro de la búsqueda de negocios (`dir_search`) y vive en otra base de D1. Ese filtro solo aparece con 10 lugares con precio.

## 2. Qué baja

`COUNT=1 node --test tests/direct-chat/comparador-d1.test.mjs`. Consultas a Supabase, sin caché:

| Pantalla | Antes | Después |
|---|---|---|
| Portada o categoría de `/precios` | 3 | 0 |
| Búsqueda | 5 | 0 |
| Un producto | 3 | 0 |
| Mi lista | 2 | 0 |
| Menú, cada 10 minutos | 1 o 2 | 0 |

Una de las 3 de la portada, y de las 5 de la búsqueda, son los combustibles: bajan con `PRICES_D1_READ`.

Filas que lee D1, con el motor local, 300 productos, 800 precios de tiendas y 400 de lugares, inventados: portada 8 987 (4 189 con los precios de tiendas vencidos, como ahora), búsqueda 3 868, un producto 593, su historial 103, una lista de diez 268. La portada y la búsqueda recorren el catálogo, igual que en Supabase; lo demás va por índice, y los precios vencidos de tiendas no se recorren.

Copiar cuesta poco: 21 llamadas y 0,55 MB la primera vez; un minuto sin cambios no agrega preguntas.

## 3. Qué no se copia

Quién reportó o decidió, notas, evidencia, recibos, el código interno de cada tienda y las palabras alternas del catálogo tal como se escribieron (van dentro del texto de búsqueda). Tampoco lo que espera o se rechazó. No hay teléfonos, correos ni cuentas en estas tablas.

## 4. Quién contesta

`scope` en D1, que viaja en la misma lectura que los datos; un cambio se nota en la respuesta siguiente:

| `scope` | Contesta | |
|---|---|---|
| `off` | Supabase | como nace |
| `compare` | Supabase | cuenta si D1 decía lo mismo |
| `all` | D1 | |

Aun en `all` contesta Supabase si la copia, o la de los lugares, las fuentes o los precios, está incompleta, es de otra base, tiene más de 10 minutos, está en pausa por una escritura, o D1 falla o tarda más de 2,5 segundos (y entonces descansa 30 segundos). También un producto que la copia no conoce. Lo vencido se calcula con la hora de la consulta.

Las cuentas van a `message_shadow`: por día, `comparador_<parte>_igual` y `dif_comparador_<parte>`, con `buscar`, `portada`, `producto`, `historial`, `tiendas`, `lista` y `menu`. No dicen qué se preguntó ni quién.

## 5. Permisos

Son datos públicos, pero cada lectura repite las reglas de Supabase. Pruebas en `tests/direct-chat/comparador-d1.test.mjs`:

| Regla | Prueba |
|---|---|
| Mismas respuestas que Supabase, en todas las pantallas y filtros | "every screen has the same answer…" |
| Lo que espera, se rechazó, aún no rige, es de un producto retirado o con receta, de una tienda apagada o de un lugar no público no sale, apagado, comparando ni encendido | "what is not published…" |
| Un precio que el equipo rechaza deja de salir en esa misma acción | la misma |
| El navegador no lee ni escribe ninguna de las cuatro | "the browser roles…" |
| Esta puerta no escribe precios; los cambios siguen exigiendo sesión, o administración con segundo factor | la misma, y `precios-d1.test.mjs` |
| D1 vieja, incompleta, caída o sin sus tablas: contesta Supabase | "off, `scope` off, old…" |

## 6. Encender, en test

1. Desplegar este código. Sin variables no cambia nada.
2. SQL 919 (después de la 829 y la 848; sin ellas se detiene) y D1 0064 (después de la 0029).
3. En GitHub, ambiente `test`: `COMPARE_D1_SYNC=1`, con `REVIEWS_D1_SYNC`, `BUSINESS_D1_SYNC` y `PRICES_D1_SYNC` ya en `1`. Desplegar y esperar `complete` en `1`.
4. `node scripts/data-d1/compare.mjs --project=<ref de test> --areas=precios,comparador` debe dar `0 differences`.
5. `COMPARE_D1_READ=1` y desplegar. Sigue contestando Supabase.
6. Comparar un día, abriendo `/precios` y sus partes:

```
npx wrangler d1 execute contratacr-datos-test --remote -c cloudflare/d1/datos/wrangler.jsonc --command "update copy_state set v='compare' where area='comparador' and k='scope'"
npx wrangler d1 execute contratacr-datos-test --remote -c cloudflare/d1/datos/wrangler.jsonc --command "select day,what,n from message_shadow where what like '%comparador%' order by day,what"
```

7. Sin `dif_comparador_…`, la primera orden con `v='all'`. Una diferencia suelta puede ser un precio que cambió en ese minuto; si se repite, no encender.

Las variables van dentro de `DATOS_D1_INTERRUPTORES`: no suman al límite de 128 por Worker.

## 7. Regresar

- **Al instante, sin desplegar:** la misma orden con `v='off'`.
- Del todo: `COMPARE_D1_READ` y `COMPARE_D1_SYNC` en `0`, desplegar, y `docs/infra/rollback/919_price_comparison_copies.sql` y `d1_0064_price_comparison.sql`. La de la 919 va antes que la de la 848 y la de la 829.

Supabase nunca dejó de estar completo: no se pierde nada.

## 8. Sin comprobar

Bases alojadas, D1 remota y sus tiempos, cuántas visitas tiene `/precios`, cuántos productos hay hoy en test, el orden alfabético exacto de esa base con tildes y signos, el tamaño del Worker compilado, navegadores y teléfonos. El historial guarda sin tope los precios reemplazados; hoy son pocos.
