# Fotos del directorio: fuentes y atribución

> **Cambio del 2026-12-12 (Isaac, consultado con su abogado):** Google Maps, las redes sociales (Facebook, Instagram) y el sitio web del propio negocio **son fuentes permitidas, siempre con crédito**, para fotos, logos, teléfono, horario y sitio web. Esto reemplaza la regla anterior «nunca Google ni redes». El cómo está en «Datos recolectados» al final. Las secciones de fuentes libres (Commons, Openverse) siguen igual.

Las fotos de lugares importados (OpenStreetMap) pueden venir de fuentes con licencia libre (dos fases, abajo) o, desde el 2026-12-12, de los datos recolectados con crédito.

## Fuentes permitidas

| Fase | Fuente | Cómo se encuentra | Estado de la foto |
|---|---|---|---|
| 1 | Wikimedia Commons | Etiquetas OSM `wikimedia_commons=File:...`, `image=` apuntando a commons/upload.wikimedia.org, o `wikidata=Q...` (imagen P18 de Wikidata) | Activa (la coincidencia es exacta: el propio objeto OSM la nombra) |
| 2 | Openverse (https://api.openverse.org/v1/images/) | Búsqueda "nombre + cantón + Costa Rica", solo si el título o las etiquetas contienen el nombre del lugar | **Pendiente**: aparece en la cola de moderación de fotos y solo se publica si el equipo la aprueba |

Licencias aceptadas (ambas fases): CC0, dominio público (PDM / Public domain), CC BY y CC BY-SA, cualquier versión. Permiten uso comercial y copias, con la atribución que exigen.

## Fuentes NO permitidas

- ~~Google Maps / Google Imágenes, Waze, TripAdvisor, Facebook, Instagram y cualquier sitio web de negocio.~~ **Reemplazado el 2026-12-12**: Google Maps, Facebook, Instagram y el sitio web del propio negocio sí se permiten, con crédito y solo con revisión de una persona (ver «Datos recolectados»). Siguen fuera Google Imágenes, Waze, TripAdvisor y otros agregadores.
- Licencias NC (no comercial) y ND (sin derivadas): ContrataCR es un servicio comercial y recodifica las fotos (tres tamaños, sin metadatos), lo que sería una obra derivada.
- GFDL o GPL solas, "fair use", marcas registradas o archivos con la restricción "nonfree": no se aceptan.
- CC BY / CC BY-SA sin nombre del autor: se omiten, porque no se podría cumplir la atribución.

## Reglas de atribución

Cada foto guarda en `dir_place_media.attribution` (jsonb): `source`, `file`, `author`, `license`, `licenseUrl`, `sourceUrl` y, en Openverse, `provider` (por ejemplo Flickr), `openverseId` y `note`. Al abrir la foto a pantalla completa la galería muestra "Foto: <Autor> · <Licencia> · Wikimedia Commons" (o el proveedor), con enlaces a la licencia y a la página de origen. La galería lee el crédito de `GET /api/fotos-lugar/<id>?meta=1`. Las fotos subidas por personas no tienen atribución y no muestran crédito. No se debe quitar ni abreviar este crédito.

## Cómo ejecutar

Siempre primero en local (`source ~/bin/pro-local-env.sh`). Ambos scripts son dry-run por defecto y rechazan una base de datos que no sea local salvo `--remote-ok`.

```
node scripts/directory/commons-photos.mjs                 # informe: etiquetas, licencias, secciones
node scripts/directory/commons-photos.mjs --apply         # descarga (1600 px), guarda y publica; idempotente
node scripts/directory/openverse-photos.mjs --section restaurant,lodging --max-queries 140          # dry run
node scripts/directory/openverse-photos.mjs --apply --section lodging --max-queries 140             # guarda PENDIENTES
```

Límites de cortesía: Commons/Wikidata máx. 2 solicitudes por segundo (las descargas de archivos, una cada 3 s: upload.wikimedia.org responde 429 con espera de 10 minutos si se le hacen ráfagas; el script espera y reintenta, y se puede relanzar sin riesgo); Openverse máx. 1 por segundo (anónimo: 1000 consultas por día, 100 por minuto). User-Agent genérico, sin correo personal. Secciones de Openverse por orden de prioridad: restaurantes, cafés y bares, hospedaje, atracciones, tours, belleza. Máximo 1 candidata por lugar.

Migraciones: 540 (columna `attribution`, origen `commons`) y 541 (origen `openverse`, nota para el revisor en la cola). Se aplican con el flujo normal de migraciones.

## Test y producción

No ejecutar en test ni en producción sin autorización de Isaac. Con su autorización: aplicar primero las migraciones 540 y 541, luego correr los scripts con las variables del proyecto correspondiente y `--remote-ok`. Los scripts guardan las fotos en el bucket privado `dir-place-photos` de Supabase (`photo_store='supabase'`); si se quieren en R2, hay que subirlas con el binding del Worker (el script no usa R2). Revisar el informe del dry run antes de `--apply` y moderar las pendientes de Openverse en Admin, Fotos.

## Vista de la calle (Mapillary)

Para lugares **sin ninguna foto propia** se muestra una imagen de la calle de Mapillary, rotulada siempre "Vista de la calle" y nunca como foto del negocio. Aprobado por el dueño el 2026-11-27.

- **Licencia**: las imágenes de Mapillary son CC BY-SA 4.0. Crédito obligatorio: "© <usuario creador> · Mapillary · CC BY-SA 4.0", con enlace a la página de la imagen en mapillary.com (`https://www.mapillary.com/app/?pKey=<id>&focus=photo`) y a la licencia. En la ficha el crédito va enlazado bajo la imagen y en la vista grande, con la nota "Imagen de la calle tomada por la comunidad de Mapillary en <mes año>. No es una foto del negocio." En las tarjetas (que ya son un enlace) el crédito va como texto. No quitar ni abreviar el crédito.
- **Sin copias**: no se descargan ni se guardan los archivos. `dir_place_street_view` (migración 543) guarda por lugar el id de la imagen, el creador, la fecha, la distancia, si mira al lugar y las últimas URL de miniatura. `GET /api/vista-calle/<placeId>[?s=2048]` responde 302 a una miniatura fresca de Mapillary (las URL vencen: se vuelven a pedir por id cuando tienen más de 1 h), con caché corta (5 min). La ruta nunca busca imágenes; si Mapillary dice que la imagen ya no existe, el lugar pasa a `none`.
- **Elección** (`src/lib/directory/street-view.ts`, pruebas en `scripts/directory/street-view.test.mjs`): imágenes en un cuadro de 40 m alrededor del lugar y, si no hay ninguna buena, de 80 m; sin panorámicas 360° (se ven deformes en una tarjeta); con creador. Orden: (1) tomada en los últimos 6 años y con la cámara mirando al lugar (rumbo de la imagen al lugar a ±50° de `compass_angle`); (2) de hasta 10 años y mirando al lugar; (3) de los últimos 6 años sin mirar al lugar, solo a 25 m o menos. Dentro de cada nivel gana la más cercana. Solo lugares con ubicación `exact` o `street`.
- **Caché**: también se guardan los resultados `none` para no volver a consultar; el script vuelve a revisar un lugar a los 90 días.
- **Token**: `MAPILLARY_CLIENT_TOKEN` (token de cliente `MLY|...`), solo en el servidor; se manda en el encabezado `Authorization: OAuth ...`, nunca en una URL, en el navegador ni en los registros. En local vive en `~/dl/secrets/mapillary.env` (el valor **entre comillas simples**, porque lleva `|`), que carga `~/bin/pro-local-env.sh`. En Cloudflare es un secreto del Worker; lo agrega Isaac: `npx wrangler secret put MAPILLARY_CLIENT_TOKEN` (en el entorno que corresponda). Sin token la ruta sigue sirviendo la URL guardada si existe y, si no, 404.
- **Límites**: el script hace como máximo 5 consultas por segundo (1 o 2 por lugar), reintenta 429/5xx con espera y se detiene tras 20 fallos seguidos o si el token es rechazado.

```
node scripts/directory/mapillary-streetview.mjs                          # dry run: restaurantes, cafés, hospedaje, belleza, talleres
node scripts/directory/mapillary-streetview.mjs --apply                  # guarda found/none por lugar; se puede cortar y relanzar
node scripts/directory/mapillary-streetview.mjs --apply --all            # todas las secciones
node scripts/directory/mapillary-streetview.mjs --vertical health --limit 50 --slug <slug> --force
```

Test y producción: solo con autorización de Isaac. Aplicar la migración 543, agregar el secreto `MAPILLARY_CLIENT_TOKEN` al Worker y correr el script con las variables del proyecto y `--remote-ok`. Para unos 16 500 lugares de las cinco secciones prioritarias son de 1 a 2 horas.

## Fotos de clientes: categorías, menú y protección (2026-11-27, migración 547)

- **Categoría** por foto (`dir_place_media.category`: `menu`, `food`, `interior`, `exterior`, `other`, o nula). El panel «Agregar fotos» la pide; "Menú" se ofrece solo en lugares de comida (`menuSectionOf` en `src/lib/directory/place-menu-link.ts`: restaurantes, cafés y bares, y panaderías, heladerías, cafeterías y delis de `food_shop`). La pestaña Fotos filtra por categoría. Las fotos de menú aprobadas forman "Menú (fotos de clientes)" en la pestaña Menú y nunca son portada si hay otra foto.
- **Crédito**: "Foto de <nombre del perfil>" (el mismo nombre de las reseñas; el id del autor nunca sale del servidor) y "Foto del negocio" para las del dueño.
- **"Ver menú" externo**: solo se muestra mientras ContrataCR no tiene menú del lugar. Es solo un enlace (`rel="noopener noreferrer nofollow"`). El orden de fuentes es `attributes.menuUrl` (etiquetas OSM `website:menu`, `menu:url`, `contact:menu`, `menu`; script `scripts/directory/backfill-menu-links.mjs`, dry run por defecto), sitio web, Instagram, Facebook y búsqueda de Google Maps.
- **Contra copias**:
  - Solo se guardan derivados de 1600/800/320 px reencodificados sin EXIF/GPS (el pipeline rechaza cualquier metadato). El original nunca se guarda.
  - El bucket de Supabase es privado. R2 se usa solo por binding y sin URL pública `r2.dev`.
  - Las fotos se sirven solo por `/api/fotos-lugar/<uuid>`, con id no adivinable.
  - Esa ruta responde 403 (`no-store`) a un Referer de otro sitio. Sin Referer (rastreadores de og:image, correo, app) o desde nuestro dominio responde 200.
  - No hay ningún endpoint que liste todas las fotos.
  - No se incrusta una marca IPTC: el pipeline rechaza a propósito todo metadato y añadirla exigiría reencodificar en el servidor.
  - Recomendado en Cloudflare (lo activa Isaac): Hotlink Protection, Bot Fight Mode o Super Bot Fight Mode y una regla WAF de límite por IP en `/api/fotos-lugar/*`. Además, la caché pública de 5 min del CDN puede servir una copia ya guardada sin volver a mirar el Referer, y Hotlink Protection cubre ese caso.

## Logos (2026-12-10)

Aprobado por Isaac el 2026-12-10 (consultado con su abogado): se puede usar el logo de un negocio para identificarlo. Las reglas de fotos de arriba no cambian.

- **Fuentes**: (1) logos de cadenas: Wikidata P154 en Wikimedia Commons, o el sitio propio de la cadena (lista en `scripts/directory/logo-chains.mjs`; un local entra por nombre exacto y sección, o por `brand:wikidata`); (2) el sitio propio del negocio (campo `website`, etiqueta OSM `contact:website`/`url` o el dominio de su correo si no es gratuito): `apple-touch-icon`, logo declarado o ícono grande. Nunca agregadores; nunca fotos ni `og:image`. (Hasta el 2026-12-11 decía también «nunca Google ni redes sociales»; desde el 2026-12-12 los logos de Google Maps, Facebook e Instagram revisados por una persona entran con `import-collected.mjs`, ver «Datos recolectados». `logos.mjs` sigue usando solo sus dos fuentes.)
- **Ante la duda, nada**: el sitio debe nombrar al negocio (dominio o título), se descartan íconos genéricos repetidos entre sitios, imágenes en blanco, fotos y tamaños menores de 96 px. Los que se descartan a ojo van en `scripts/directory/logo-rejects.json`.
- **Sitios hallados a mano** (búsqueda web y Wikidata, con nombre y lugar comprobados): van en `scripts/directory/logo-research.json` (`sites` por slug, `commons` = archivo de Commons por slug) y pasan los mismos filtros.
- **Guardado**: fila `dir_place_media` con `kind='logo'`, `origin='seed'`, `sort=100`, `attribution.source='logo-import'` (método, página e imagen de origen); PNG de 256 px sobre blanco en el bucket público `dir-logos`. No es una foto: no sale en la galería, la portada ni el conteo. Un logo del dueño (sort 0) siempre gana. Sin migración.
- **Sin logo**: la app dibuja un monograma (iniciales sobre el color de la categoría, `src/lib/directory/monogram.ts`). Los pines del mapa conservan el ícono de la categoría.

```
node scripts/directory/logos.mjs --env-file <.env> --remote-ok --cache <carpeta>            # dry run: descarga, informe y hojas de revisión (sheet-*.png)
node scripts/directory/logos.mjs --env-file <.env> --remote-ok --cache <carpeta> --apply    # sube e inserta; 1 escritura por segundo; se puede relanzar
```

**Retiro a pedido del negocio** (el logo no vuelve en corridas siguientes):

```
node scripts/directory/logos.mjs --env-file <.env> --remote-ok --remove --slug <slug-del-negocio>
node scripts/directory/logos.mjs --env-file <.env> --remote-ok --remove --domain <sitio.com>     # también --chain <id>, --qid <Q…>, --all
```

## Datos recolectados: Google Maps, redes y sitio web (2026-12-12, migración 760)

Aprobado por Isaac el 2026-12-12 con su abogado. El recolector junta, por negocio, fotos, logo, teléfono, horario y sitio web. Una persona revisa las imágenes (`review.json` del piloto o `batch-NNN.decisions.json` del recolector) y `scripts/directory/import-collected.mjs` carga **solo lo marcado para conservar**.

- **Crédito obligatorio.** Cada foto guarda `attribution` = `{importer:'import-collected', source:'google-maps'|'facebook'|'instagram'|'website', sourceUrl, provider, author?, collectedAt}`. La galería muestra «Foto: <autor> · Google Maps» (o Facebook, Instagram, «Sitio web del negocio») enlazado a la página de origen. Sin página `https` de origen, la imagen no se importa.
- **Fotos**: `dir_place_media` con `origin='collected'`, activa, `sort=6`, `category` según la revisión (comida → food, menú → menu solo en comida, interior, exterior/entrada/rótulo → exterior, producto → other). Máximo 1280 px; pasan por el mismo pipeline que las subidas (tres WebP 1280/800/320 sin metadatos, rutas `dir-places/<id>/{1600,800,320}.webp`) en el bucket privado `dir-place-photos` (`photo_store='supabase'`).
- **Logo**: uno por negocio (prioridad sitio web, Google, Facebook, Instagram), WebP de 256 px sobre blanco en el bucket público `dir-logos` (`collected/<sha256>.webp`; el script agrega `image/webp` a los tipos permitidos del bucket). Fila `kind='logo'`, `origin='seed'`, `sort=100`. Si el negocio ya tiene cualquier fila de logo (incluso quitada), no se toca. Un logo del dueño (sort 0) siempre gana.
- **Teléfono, sitio web y horario**: solo si el campo está **vacío** y la coincidencia es «alta», con `dir_place_mutate` (revisión, historial y procedencia con la fuente real: `google-maps`, `website`…, referencia = página de origen, fecha = `collectedAt`). El horario solo si el negocio no tiene ninguna fila de horario. Nunca un enlace de red social como sitio web.
- **Nunca** en negocios reclamados, con administrador activo, verificados o no publicados.
- **Al informe, no a la base**: teléfonos que no coinciden (con la base o entre fuentes), «Cerrado permanentemente» (no se escribe nada de ese negocio y no se despublica solo), coincidencias que no son «alta» (sus campos no se llenan; sus imágenes sí, si la persona las conservó) y horarios que no se pueden leer.
- **Control de tamaño** antes de cada lote: `dir_import_size_usage()` (migración 760, SECURITY DEFINER, solo `service_role`) da el tamaño de la base y el uso de Storage (todos los buckets). Avisa al 80 % y se detiene al 90 % (base de test 500 MB, Storage 1 GB del plan gratis). Sin esa función `--apply` no corre.
- **Almacenamiento**: R2 no está disponible desde esta máquina. La cuenta de Cloudflare con sesión en wrangler responde «Please enable R2 through the Cloudflare Dashboard», y el ambiente `test` de GitHub no tiene credenciales `R2_*`. Por eso las fotos van a Supabase Storage. Cuando Isaac active R2 (o dé credenciales de R2 para test), `scripts/storage/copy-place-photos-to-r2.mjs` puede pasarlas a R2 como a cualquier foto con `photo_store='supabase'`.

```
node scripts/directory/import-collected.mjs --env-file <.env.test> --remote-ok --data <recolector>/data --review <recolector>/review     # simulación
node scripts/directory/import-collected.mjs --env-file <.env.test> --remote-ok --data <recolector>/data --review <recolector>/review --apply
node scripts/directory/import-collected.mjs --env-file <.env.test> --remote-ok --results <piloto>/results.json --review <piloto>/review.json
```

Opciones: `--slug <slug>`, `--batch 25`, `--report <archivo.json>` (por defecto `import-report.json` junto a los datos), `--no-images` (solo simulación), `--db-limit-mb 500`, `--storage-limit-mb 1024`. Rechaza siempre producción y cualquier base no local sin `--remote-ok`.

**Retiro a pedido** (también lo que no se debió subir). Las filas quedan `removed` y una corrida nueva no las vuelve a subir porque su id ya existe:

```
node scripts/directory/import-collected.mjs --env-file <.env.test> --remote-ok --remove --slug <slug> [--apply]
node scripts/directory/import-collected.mjs --env-file <.env.test> --remote-ok --remove --source google-maps [--apply]
```

El retiro quita fotos y logos. El teléfono, el horario y el sitio web llenados no se revierten solos: se corrigen desde Admin, y la procedencia dice de dónde vinieron.

**Tamaño medido con el piloto (20 negocios, 2026-12-12).** 11 negocios con algo que escribir: 53 fotos, 4 logos, 5 teléfonos, 1 sitio web y 7 horarios. Cada foto ocupa unos 243 KB (1280 px 156 KB + 800 px 70 KB + 320 px 17 KB). Por cada 1000 negocios de la cola: Storage ≈ 590 MB y base ≈ 13 MB. Por cada 1000 negocios con datos: Storage ≈ 1,07 GB y base ≈ 24 MB. En la base cuentan sobre todo las filas de `storage.objects` (3 por foto) y de `dir_place_media`, y el historial de `dir_place_mutate` (la tarea `test-size-watchdog` de test lo vacía al pasar de 420 MB). Es una cota alta, sin contar la compresión. Con Storage gratis de 1 GB caben unos 900 negocios con fotos. Para todo el país hace falta R2, o menos fotos o fotos más pequeñas por negocio.
