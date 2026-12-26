# Copia de los perfiles profesionales en Cloudflare D1

Fecha: 2026-12-23. La ficha pública y la búsqueda de profesionales, servidas desde Cloudflare. **Apagada por defecto**: sin las variables de abajo el sitio lee la base como siempre. Mismo diseño que `directorio-d1.md` y la misma base D1, con tablas y variables propias.

## 1. Qué lee un visitante sin cuenta

Medido con datos sintéticos (436 perfiles visibles, 3,3 KB por perfil); los tamaños reales dependen de cada perfil. «En frío» = sin nada guardado: después de un despliegue, de un cambio del equipo o de cinco minutos.

| Pantalla | Lecturas en Supabase hoy | Cuándo | Con la copia |
|---|---|---|---|
| Ficha y `/api/professionals/[slug]`: perfil con reseñas, resto de columnas, contacto, contexto de reseñas, seguidores | 5 (hasta 9 con una dirección vieja o corta), unos 17 KB | en frío, por perfil | 0 |
| Ficha: suspensión y formación, archivo de CV, CV del panel | 3 | **cada visita, dos veces** (página y la recarga del navegador) | 0 |
| Ficha: promociones, empleos, teléfono público | 3 | cada visita | 0 |
| Ficha, desde el navegador: promociones y empleos otra vez | 2 | cada visita | 0 |
| Ficha de una categoría de negocio: ¿ya se pasó a negocio? | 1 o 2 | cada visita | 0, salvo si se pasó |
| Horarios de atención (una lista para todos) | 1, 13 KB | en frío | 0 en la búsqueda |
| Portada, `/buscar`, secciones, guías de precios, similares, asistente: búsqueda | 2 (perfiles y seguidores), de 1 a 800 KB | en frío, por cada combinación de filtros | 0 |
| Conteo por oficio y provincia (portada, páginas de oficio, mapa del sitio) | 1, todos los perfiles visibles | cada hora | 0 |

**Siguen en Supabase:** votos y reacciones de las reseñas (2 funciones por ficha con reseñas; tienen su copia aparte, `votos-d1.md`), el registro de la visita, los límites de uso, los datos de contacto para quien tiene sesión, `confirmedLegacyLinks` en secciones de negocios (tiene su copia aparte, `enlaces-d1.md`), el reintento del asistente que busca fichas recién publicadas, y toda ficha que no está en la copia: oculta del buscador, rechazada, de cuenta cerrada, dirección mal escrita o dirección corta de dos personas.

## 2. Piezas

| Pieza | Archivo |
|---|---|
| Tablas de D1 | `cloudflare/d1/directorio/migrations/0003_professionals.sql` |
| Lo que la base anota y entrega | `supabase/migrations/793_professionals_public_copy.sql` (se deshace con `docs/infra/rollback/793_…`) |
| Sincronización (cron de cada minuto) y lo que se guarda | `src/lib/professionals/d1/sync.ts` |
| Lector de búsqueda, ficha y horarios | `src/lib/professionals/d1/read.ts` |
| Interruptor, tiempo límite y actualización inmediata | `src/lib/professionals/d1/index.ts` |
| Dónde se usa | `src/lib/queries/professionals.ts`, `src/lib/queries/supply.ts`, `src/lib/work-hours-server.ts` |
| Variables de cada ambiente | `scripts/cloudflare/directory-d1-binding.mjs` |

La búsqueda escribe sus filtros una sola vez: `CopySearch` entiende las mismas llamadas que supabase-js y las pasa a SQL de D1. Un filtro que no conoce se responde en la base.

## 3. Qué se guarda

Solo perfiles que la búsqueda pública puede mostrar, y solo lo que un visitante sin cuenta ya recibe. No se guardan correo, cédula, notas, motivos, moderación, quién sigue ni **ningún número de WhatsApp**: solo si hay uno. El teléfono se guarda únicamente si el profesional acepta llamadas, que es el que la página ya imprime. De un servicio apagado queda solo su categoría. Las provincias y cantones de cobertura se guardan para filtrar.

Quien tiene sesión recibe los datos de contacto de la base, como hoy.

## 4. Retiros

Suspender, ocultar, rechazar, retener, cerrar o eliminar una cuenta saca el perfil:

- **En la misma acción**, si pasa por el servidor: `invalidateProfessionalCache()` copia los cambios pendientes antes de responder. Si falla, la copia no se usa hasta la siguiente corrida completa.
- **En la corrida siguiente** (un minuto) si el cambio vino de otro lado: los disparadores anotan todo, también SQL directo. Además se dejan de usar las listas guardadas.
- **En la comparación diaria** (2 a 5 a. m.), si nada de lo anterior lo vio.

Cada respuesta de la base trae su hora y se atienden de una en una, así que una lectura vieja no devuelve a nadie. Si la sincronización falla, la copia se sigue usando 10 minutos como máximo. La caché de páginas anónimas no cambia.

## 5. Tráfico de Supabase

Una pregunta por minuto (88 bytes sin cambios; cerca de 1 KB con encabezados, 1,4 MB al día), solo los perfiles que cambiaron (unos 3 a 8 KB cada uno) y una lista de huellas al día (36 KB). Con 200 cambios al día: **de 2 a 3 MB diarios**. La primera carga es una sola vez, unos 2 a 4 MB. El tamaño real por perfil no se ha medido.

## 6. Encender (primero test; producción, de noche)

Requiere la base D1 del directorio (`DIRECTORY_D1_DATABASE_ID` y `_NAME`). No depende de `DIRECTORY_D1_SYNC` ni de `DIRECTORY_D1_READ`.

1. `npx wrangler d1 migrations apply contratacr-directorio-test --remote -c cloudflare/d1/directorio/wrangler.jsonc` (producción: `contratacr-directorio`).
2. Aplicar la migración 793 con el flujo de siempre.
3. En el ambiente de GitHub crear `PROFESSIONALS_D1_SYNC=1` y desplegar. Se llena en dos o tres minutos.
4. Revisar: `npx wrangler d1 execute contratacr-directorio-test --remote -c cloudflare/d1/directorio/wrangler.jsonc --command "select k,v from pro_state; select count(*) from pro"`. `complete` debe ser 1, `hold` 0 y la cantidad, la de perfiles visibles.
5. Crear `PROFESSIONALS_D1_READ=1` y desplegar.

**Apagar:** `PROFESSIONALS_D1_READ=0` y desplegar. Sin esperar un despliegue: `update pro_state set v='apagada' where k='schema'` en D1 detiene la lectura y la sincronización de inmediato; se vuelve a encender con `v='1'`. Con `PROFESSIONALS_D1_SYNC=0` la base deja de anotar a los dos días, y al volver se compara todo.

Si cambia lo que se guarda (`encodeProfile`): `update pro set h=''; update pro_state set v='0' where k='complete'` vuelve a copiar todo.

## 7. Pruebas

- `node --test tests/direct-chat/profesionales-d1.test.mjs`: reglas de la copia sobre SQLite.
- `scripts/professionals/d1/`: contra Postgres y una D1 locales. Crear `d1_bench_prof` con el esquema de la base local (`pg_dump --schema-only`), las filas de `provincias`, `cantones` y `categories`, la 793 y `bench-seed.sql`. Después `compare.mjs` (copia contra base) y `sync-check.mjs` (disparadores, retiros, privacidad; edita los datos). Nunca usan una base alojada.

Resultado del 2026-12-23: 511 búsquedas (15 791 tarjetas), 436 fichas y 241 direcciones no visibles, viejas, cortas o inexistentes, con **0 diferencias**; `sync-check.mjs`, 34 comprobaciones correctas. Una búsqueda lee en promedio 618 filas de D1 y una ficha, 24.

Diferencias conocidas, a propósito:

- Empates al ordenar por precio o por cantidad de reseñas: la base no tiene regla; la copia pone primero el más nuevo.
- Con más de 500 resultados, la base corta antes de quitar cuentas cerradas y la copia después, así que muestra alguno más.
- En listas muy largas la base no devuelve los seguidores (la dirección de la consulta es demasiado larga) y salen en 0; la copia trae el número correcto.
- El HTML de la ficha ya no trae el número de WhatsApp para quien no tiene sesión. Hoy viene en el HTML y desaparece cuando el navegador recarga los datos.

Sin medir: tiempos en la D1 real y la ficha completa dibujada en un navegador.
