# Anuncios de vehículos e inmuebles en Cloudflare D1

Fecha: 2026-12-24. Grupo 9 de `resenas-d1.md`. **Apagado por defecto.** Mismo diseño que `resenas-d1.md`; aquí solo está lo que cambia. Se enciende con `encender-d1-en-test.md`. La sección está apagada en producción y encendida en test (`DIRECTORY_LISTINGS_ENABLED`).

## 1. Qué entra

| | Ahora puede contestar la copia |
|---|---|
| Página de un anuncio y su formulario de solicitud | `/vehiculos/v/…`, `/inmuebles/i/…`, `/solicitar` |
| Los anuncios de un negocio | bloque de la ficha pública de agencias e inmobiliarias |
| Marcas con vehículos publicados | `/vehiculos` |
| Dónde está el archivo de una foto | `/api/anuncios/foto/[id]` |

**Datos copiados** (área `anuncios`): `dir_listing_pages`, la respuesta pública de cada anuncio (la misma de `dir_listing_public`), y `dir_listing_photo_files`, las rutas de sus fotos. **Solo mientras el anuncio es público.** Al venderse, retirarse o pasar a revisión sale de la copia.

**No salen de Supabase:** quién vende, la ubicación exacta (la pública ya viene corrida), placa, VIN, plano y folio, los borradores y lo que está en revisión, las solicitudes de compradores con sus datos, quién guardó qué, el historial, los recibos y las visitas.

**Siguen en Supabase, a propósito:** el inventario del vendedor, las solicitudes, las estadísticas, y la búsqueda de `/vehiculos` y `/inmuebles` (`dir_search`, que ya tiene su caché compartida). Los guardados tienen su propia copia (`guardados-d1.md`). Los contadores se deciden aparte (`contadores-propuesta.md`).

**Cuándo se ve un cambio.** Lo que cambia el vendedor, en la misma acción. Lo que cambia por otro lado (nombre del negocio, una decisión directa en la base), en el minuto siguiente. El vencimiento de un anuncio y el de un financiamiento declarado se revisan con el reloj en cada lectura.

No necesita otra área. Lo que la copia no conoce se pregunta a Supabase, que decide: por eso un código inexistente sigue costando una consulta.

**Que el vendedor publique y corrija primero en D1: sin construir. Su ruta ya está en el Worker principal (2026-12-30).** Un anuncio lleva datos que no pueden ir sin cifrar (ubicación exacta, placa, VIN, plano y folio), y solo el principal tiene la base cifrada. Por eso se movió la ruta y no la clave, que sigue en un solo Worker.

- El inventario del vendedor se pide en `/api/negocio/anuncios`. El código es uno solo, `src/lib/directory/inventory-route.ts`, y contesta igual que antes: sigue guardando en Supabase.
- `/api/pro/dir-listings` sigue en el auxiliar, para las pantallas ya abiertas. Se puede quitar unas semanas después de publicar.
- **Los permisos no cambian.** La dirección nueva no empieza con `/api/pro`, así que `src/lib/pro/moved.ts` le dice al middleware que la juzgue con su nombre de siempre: solo el equipo del sitio mientras Mi negocio esté cerrado, segundo paso, rol en el negocio de otra persona y actividad del equipo. Otra ruta que se mueva se anota ahí y en `PRO_API_PREFIXES`.
- **Tamaño:** suma 9,8 KiB comprimidos al principal, de unos 289 libres. Medido con una construcción completa sin separar, contando lo que solo carga esa ruta; la cifra exacta la da "Worker size budget" al publicar, que detiene el despliegue si se pasa.
- Las fotos, las solicitudes y las estadísticas (`/api/pro/dir-listing-*`) se quedan en el auxiliar: no llevan esos datos.

Lo que sigue, cuando se decida encender la sección: el inventario primero en D1, cifrado, con el mecanismo de `soporte-primero-d1.md`.

## 2. Piezas

Puerta: `src/lib/directory/d1/listings.ts`. Lecturas: `listings-copy.ts`. Tablas de D1: `cloudflare/d1/datos/migrations/0010_listings.sql`. SQL: `supabase/migrations/818_listing_copies.sql`, después de la 814; no depende de la 815, la 816 ni la 817. No cambia ninguna tabla ni agrega preguntas por minuto. Sin la 818 o la 0010, esta área no copia y contesta Supabase.

## 3. Permisos

Pruebas en `tests/direct-chat/anuncios-d1.test.mjs`.

| Regla | Dónde | Prueba |
|---|---|---|
| Solo entra lo que cualquiera puede ver | vistas de la 818, hechas con las lecturas públicas de la 310 y la 599 | "the lists of tables and columns are the same, and what nobody may see never leaves the database" |
| Un anuncio vencido no se muestra aunque siga en la copia | `expires_at` en cada consulta de `listings-copy.ts` | "a listing and a declaration end by the clock…" |
| La foto de un borrador solo la ve su vendedor, y lo decide Supabase | `/api/anuncios/foto/[id]` | "on: the same answers as the database…" |
| Lo que el vendedor retira deja de verse de inmediato | `writeArea` en `inventory-route.ts` y en las rutas de `/api/pro/dir-listing*` | "what the seller changes is seen at once…" |
| Un solo archivo lee la copia, y toda escritura pasa por ella | | "only these files read the copy…" |
| La dirección nueva contesta como la vieja; otra cuenta y sin sesión, no; repetir no cambia dos veces; una falla a la mitad no guarda nada | `inventory-route.ts` | "the inventory at its address in the main Worker…" |
| La dirección nueva pasa por los mismos permisos | `moved.ts` | "a route of Pro at an address of the main Worker…", en `pro-permiso-en-el-middleware.test.mjs` |
| Vistas y tablas | solo la llave de servicio | "the browser roles cannot read any of this…" |

## 4. Regresar

`LISTINGS_D1_READ=0` y desplegar. De inmediato: `update copy_state set v='apagada' where area='anuncios' and k='schema'` en D1; vuelve con `v='1'`. Apagado total: `LISTINGS_D1_SYNC=0`. Reversa del SQL: `docs/infra/rollback/818_listing_copies.sql`, **antes** que la de la 814.

## 5. Consumo

Con la copia, la página de un anuncio y cada foto pasan de 1 y 2 consultas a Supabase a ninguna. Un minuto sin cambios no agrega preguntas. Filas leídas en una D1 local con unos 250 anuncios: un anuncio, 14; los de un negocio, 209; las marcas, 200; una foto, 15.

## 6. Pruebas

`node --test tests/direct-chat/anuncios-d1.test.mjs` y `node scripts/data-d1/compare.mjs --bench` (2026-12-24: 0 diferencias). La comparación no cuenta como diferencia un anuncio que venció hoy: sale de la copia en la revisión diaria.

**Sin comprobar:** la D1 real y sus tiempos; la 818 en el Postgres alojado; las pantallas en un navegador; subir una foto por su ruta.

Los anuncios y las solicitudes de una cuenta eliminada: `cuenta-eliminada.md`.
