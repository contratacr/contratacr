# Reclamos y encargados en Cloudflare D1

Fecha: 2026-12-24. Octavo grupo del paso 2 de `salida-de-supabase.md`. **Apagado por defecto.** Mismo diseño que `resenas-d1.md`; aquí solo está lo que cambia. Se enciende con `encender-d1-en-test.md`.

## 1. Qué entra

| | Ahora puede contestar la copia | Escribe |
|---|---|---|
| Qué negocios administra una persona | "Mi negocio" y sus páginas, `GET /api/negocio`, `/perfil`, `/reservas` y `/lugar` sin negocio elegido, la ficha pública con sesión, y en Pro el menú, las reservas, los eventos y la entrada a esos módulos | crear un negocio y verificar su teléfono, reclamar, y la decisión del equipo |
| Sus reclamos en espera | "Mi negocio" y `GET /api/negocio` | reclamar, pedir el código y verificarlo |
| Las marcas que administra | `GET /api/pro/brand-info` | la misma ruta, reclamar una marca y la decisión del equipo |
| Números del panel | globo del menú, salud y analítica de negocios | — |
| Las dos colas de reclamos | **solo cuando están vacías** | decidir, en `POST /api/admin/directorio` |

**Datos copiados** (área `reclamos`):
- `dir_claim_states`: que existe un reclamo y cuándo se hizo. Qué negocio, quién y con qué método, **solo mientras espera**; al cerrarse, los tres se borran de la copia.
- `dir_brand_claims_waiting`: que hay un reclamo de marca esperando y desde cuándo. Nada más.
- `dir_brand_managers`: marca, persona y si sigue activa.
- `dir_claimed_brands`: la revisión de cada marca reclamada y su identificador de Wikidata. El resto de la marca ya está en `ficha`; la copia de las colas es solo para administradores y no se usa aquí.

Los encargados de los negocios (`dir_place_managers`) ya se copiaban con las reseñas.

**No salen de Supabase, por sensibles:** los documentos y su ruta, la evidencia, las notas, el correo del reclamo, los códigos, sus huellas e intentos, la revisión de teléfono, los permisos sanitarios, el historial de cada reclamo, y quién decidió y por qué. Por eso, si alguien espera en una cola, el panel la pide entera a Supabase.

**Siguen en Supabase, a propósito:**
- Todo permiso: la copia solo sirve para mostrar una lista. Cada herramienta vuelve a comprobar a la persona en la función SQL.
- Las páginas "Fotos" y "Reseñas" de "Mi negocio": muestran datos del negocio sin otra comprobación, así que su lista de negocios se lee siempre de Supabase (`businessPage(…, true)`).
- El estado de un reclamo (`dir_claim_read`) y las formas de reclamar (`dir_claim_options`): dependen del código y del correo del negocio.
- A quién avisar, y si alguien puede subir fotos o ver el financiamiento de un anuncio.
- `dir_place_claim_events` y `dir_place_permits`: el sitio no los lee.

**Cuándo se ve un cambio.** Cada escritura del sitio espera a la copia. Un cambio hecho directo en la base llega en el minuto siguiente.

Necesita `REVIEWS_D1_SYNC` y `PLACE_D1_SYNC` en `1`. Va en la base **privada**.

## 2. Piezas

Puerta: `src/lib/directory/d1/claims.ts`. Lecturas: `claims-copy.ts`. Tablas de D1: `cloudflare/d1/datos/migrations/0009_claims.sql`. SQL: `docs/infra/por-aplicar/816_claim_copies.sql`, después de la 814; no depende de la 815. No cambia ninguna tabla ni agrega preguntas por minuto. Sin la 816 o la 0009, esta área no copia y contesta Supabase; las demás siguen igual.

Un código equivocado solo cambia los intentos: no se anota.

## 3. Permisos

Pruebas en `tests/direct-chat/reclamos-d1.test.mjs`.

| Regla | Dónde | Prueba |
|---|---|---|
| Sin sesión, con la cuenta cerrada o eliminada no hay lista en `/api/negocio/*`, y la copia no se abre | rutas (`businessContext`) | "nobody receives the businesses, claims or brands of another account…" |
| Negocios: solo los de la persona de la sesión, con su permiso activo y el negocio reclamado | `placesOfManager` | la misma: otra persona, encargado inactivo, dueño de otro negocio, quien reclamó el mismo y administrador |
| Reclamos en espera: solo los propios | `openClaims` | la misma |
| Marcas: solo las que administra | `brandsOfManager` | la misma |
| Aparecer en una lista no da permiso, ni con una copia alterada | funciones SQL | la misma |
| Colas, números y decisiones: administrador con su segundo paso | rutas (`getApiAdmin`), `readClaimQueues` | "no queue, number or decision for anyone but an administrator…" |
| Lo sensible no está en la copia | 816 | "the lists of tables and columns are the same; proofs, notes…" |
| Vistas y tablas | solo la llave de servicio | "the browser roles cannot read any of this…" |

## 4. Regresar

`CLAIMS_D1_READ=0` y desplegar. De inmediato: `update copy_state set v='apagada' where area='reclamos' and k='schema'` en D1; vuelve con `v='1'`. Apagado total: `CLAIMS_D1_SYNC=0`; si no se va a volver a usar, vaciar las cuatro tablas. Reversa del SQL: `docs/infra/rollback/816_claim_copies.sql`, **antes** que la de la 814.

## 5. Consumo (estimación)

| | Hoy en Supabase | Con la copia |
|---|---|---|
| Ficha pública con sesión, "Mi negocio" y el menú de la cuenta | 1 consulta; 2 para un encargado | 0 |
| Los mismos, con un reclamo en espera | 2 más | 0 |
| Números del panel | 1 cada uno | 0 |
| Cola de reclamos | 1, y otra por los nombres | 0 si está vacía; igual que hoy si no |
| Un minuto sin cambios, las doce áreas | | 1 pregunta, 2 bytes |

Filas leídas en una D1 local: negocios de quien administra 60, 217; de quien no administra, 36; reclamos propios, 61; marcas de quien administra 5, 57; reclamos de una semana, 483.

## 6. Pruebas

`node --test tests/direct-chat/reclamos-d1.test.mjs` y `node scripts/data-d1/compare.mjs --bench` (2026-12-24: 0 diferencias; con `--spoil`, 1).

**Sin comprobar:** la D1 real y sus tiempos; la 816 en el Postgres alojado; las pantallas en un navegador; un código por correo de verdad.

## 7. Al eliminar una cuenta

Sin cambios todavía, tampoco en la copia: en Supabase quedan sus reclamos con su correo, nota y evidencia, los documentos en el almacenamiento privado, y su permiso de encargado activo, con el negocio marcado como reclamado. Hay que decidir qué pasa con un negocio cuyo único dueño se va antes de escribir ese SQL.
