# Mapas: MapLibre + OpenFreeMap (2026-11-18)

Decisión del dueño (2026-11-18): **mostrar** mapas deja Google Maps JS y pasa a
MapLibre GL JS con teselas vectoriales de OpenFreeMap. **Buscar direcciones**
sigue en Google (Places Autocomplete + Geocoder): en 30 consultas de Costa Rica
Google acertó 29, Photon 22 y Nominatim 24.

Estado: solo local (rama Pro). Nada de esto está desplegado.

## Qué usa cada cosa

| Pieza | Archivo | Proveedor |
|---|---|---|
| Mapa de resultados de servicios (`/buscar`, `/servicios/…`) | `src/components/maps/search-map-panel.tsx` | MapLibre + OpenFreeMap |
| Zonas de trabajo del profesional (registro y perfil) | `src/components/maps/workplaces-picker.tsx` | MapLibre; buscador de dirección y nombre del punto con Google |
| Mapa de un lugar (`/negocios/<slug>`) | `src/components/maps/places-map.tsx` desde `place-page.tsx` | MapLibre |
| Mapa de sucursales (`/marca/<slug>`) | `places-map.tsx` | MapLibre |
| «Ver en el mapa» en las listas del directorio | `src/components/maps/results-map-toggle.tsx` | MapLibre, se descarga al abrirlo |
| Autocompletado de dirección (inicio, filtros de búsqueda, buscador del selector de zonas) | `landing-hero.tsx`, `search-filters.tsx`, `workplaces-picker.tsx` | Google, se carga al enfocar el campo |
| Centrar el mapa en la provincia/cantón filtrado | `src/lib/maps/cr-area-centers.ts` | Tabla fija (límites de OSM), sin geocodificador |
| «Cómo llegar» | `directionsLinks()` en `src/lib/maps/maplibre.ts` | Enlaces simples a OpenStreetMap, Google Maps y Waze (sin API ni clave) |

Las páginas que solo muestran un mapa **no cargan Google**. Google se pide
cuando la persona enfoca un campo de dirección, o en el selector de zonas cuando
marca un punto (para poner nombre a la dirección).

MapLibre (`maplibre-gl@6.16.0`; la 5.24.0 tenía el aviso GHSA-jrc7-96c5-q579,
XSS en `DOM.sanitize`, corregido desde 6.4.1) se importa con `import()` desde un
efecto: `src/lib/maps/maplibre-runtime.ts` es un chunk aparte (librería y URL
del worker) que no entra en la carga inicial de ninguna página. La hoja
`maplibre-gl.css` (~10 KB gzip) sí se importa estática en cada componente de
mapa: si viaja en el chunk diferido, React la inserta como `<link>` en tiempo de
ejecución con una promesa de carga sin manejar, y Safari/WebKit, al salir de la
página mientras carga, la rechaza con el evento de error («Unhandled Promise
Rejection: [object Event]»). La 6.x es
solo ESM (import de espacio de nombres, sin `default`) y corre su worker desde
`maplibre-gl-worker.mjs`: `setWorkerUrl(new URL(..., import.meta.url))` hace que
el bundler lo emita como archivo con hash del mismo origen (`worker-src 'self'`).
Requiere WebGL 2.

## Variable de entorno

`NEXT_PUBLIC_MAP_STYLE_URL` — URL `https://` de un estilo MapLibre (style JSON).
Sin ella se usa `https://tiles.openfreemap.org/styles/liberty`, retocado por
`brandMapStyle()` (ver «Colores del mapa»). Otros estilos de OpenFreeMap:
`positron` (gris, el anterior) y `bright`; esos se usan tal cual.

Desde 2026-12-21 no hay política de contenido de origen (`img-src`, `connect-src`)
en `src/middleware.ts`: la versión de solo aviso se quitó porque no tenía dónde
reportar. Si se vuelve a poner, el origen del estilo y de sus teselas, fuentes y
sprites tiene que ir en `img-src` y `connect-src`.

## Colores del mapa (2026-11-19)

El dueño vio el mapa «muy apagado» con `positron` (escala de grises). Se
compararon en los mapas reales (lugares, resultados de profesionales y mini mapa
del lugar; San José y todo el país) `positron`, `liberty`, `bright` y `positron`
recoloreado. Elegido: **`liberty` con retoques**, porque trae el color que hace
falta (parques y bosques verdes, agua azul, relieve suave a escala de país,
hospitales en rosa) y solo hubo que calmarlo:

- `liberty`/`bright` tal cual pintan casi todas las calles de amarillo y, desde el
  zoom 15, muestran íconos de buses, comercios y salud que compiten con nuestros
  marcadores celestes; además levantan los edificios en 3D.
- `positron` recoloreado quedaba limpio pero plano en la ciudad (sin jerarquía de
  vías ni usos del suelo).

`brandMapStyle()` (`src/lib/maps/maplibre.ts`, aplicado con `transformStyle` al
crear el mapa) deja calles blancas, vías primarias en amarillo suave y autopistas
en amarillo más cálido (como Google/Yelp), agua `#a9d3f2`, parques `#cfe8c3`,
fondo `#f5f3ee`, hospitales más suaves, y quita las capas `poi_*`, `building-3d`
y las flechas de un sentido. Solo cambia colores y visibilidad: ninguna petición
extra. Si `NEXT_PUBLIC_MAP_STYLE_URL` apunta a otro estilo, no lo toca.

Lo que pide `liberty` y ya estaba permitido: estilo, teselas vectoriales
(`/planet`), relieve en PNG (`/natural_earth/ne2sr/…`), sprites
(`/sprites/ofm_f384/ofm`, escudos de rutas y patrones) y glyphs, todo en
`tiles.openfreemap.org`.
Las fuentes son las mismas tres de `positron` (Noto Sans Regular, Bold e Italic),
así que los glyphs locales cubren el estilo completo.

## Atribución

El control de atribución de MapLibre (compacto, «i» abajo a la derecha) muestra el
texto del TileJSON de OpenFreeMap: «OpenFreeMap © OpenMapTiles Data from
OpenStreetMap». No se debe ocultar: la licencia ODbL de OpenStreetMap la exige.
Si se cambia de proveedor, su estilo trae su propia atribución.

## Plan B si OpenFreeMap falla (no tiene SLA)

Solo hay que cambiar `NEXT_PUBLIC_MAP_STYLE_URL` (y la CSP si cambia el host):

1. **MapTiler Cloud** (Flex, USD 30/mes, 25k sesiones):
   `https://api.maptiler.com/maps/streets-v2/style.json?key=<clave>`. Hosts:
   `api.maptiler.com`. El plan gratis no permite uso comercial.
2. **Stadia Maps** (Starter USD 20/mes):
   `https://tiles.stadiamaps.com/styles/alidade_smooth.json?api_key=<clave>`.
   Hosts: `tiles.stadiamaps.com`. El plan gratis no permite uso comercial.
3. **PMTiles propio** (Protomaps): extracto de Costa Rica en R2/S3, estilo propio
   servido por nosotros, y el protocolo `pmtiles://` registrado en MapLibre
   (`maplibre.addProtocol`). Requiere un cambio pequeño de código y el paquete
   `pmtiles`. Hosts: el del bucket.

No usar `tile.openstreetmap.org` directamente: su política prohíbe el uso
comercial intensivo y puede bloquear sin aviso.

## Comportamiento y accesibilidad

- Marcadores de resultados: `<button>` con nombre accesible («3. Nombre, ver
  perfil»), navegables con Tab; en escritorio el foco o el paso del ratón muestran
  la ficha, el clic abre el perfil; en el teléfono el toque muestra la ficha.
- Mapas del directorio: los marcadores de sucursales son enlaces con nombre; el
  de un solo lugar es una imagen con nombre.
- El mapa de resultados ocupa toda la pantalla en el teléfono, así que conserva el
  arrastre con un dedo. Los mapas incrustados (lugar, marca, listas, selector de
  zonas) usan `cooperativeGestures`: un dedo desplaza la página, dos dedos mueven
  el mapa, y en escritorio hace falta Ctrl/⌘ + rueda para acercar.
- Textos de los controles en español con «usted» (`mapLocale()`).
- Sin WebGL 2 el mapa muestra «Mapa no disponible» y la lista sigue funcionando.
- En el teléfono, el mapa de resultados (profesionales y secciones del
  directorio) queda debajo de la hoja de resultados, que descansa a media
  pantalla. `sheetAwarePadding()` agrega ese alto como margen inferior al
  encuadrar, para que los puntos queden en la parte visible y no detrás de la
  hoja (antes, en /farmacias se veía Nicaragua y Costa Rica quedaba tapada).
- Zoom: el de MapLibre es uno menos que el de Google (teselas de 512 px).
  `MapFocusTarget.zoom` sigue en la escala de Google y el panel resta 1.

## Letras del mapa (glyphs) servidas desde nuestro sitio

`createMap()` reescribe con `transformRequest` las peticiones de glyphs de
OpenFreeMap para los rangos latinos (`0-255`, `256-511`, `8192-8447`) de
Noto Sans Regular/Bold/Italic hacia `public/map-fonts/` (licencia OFL en
`public/map-fonts/OFL.txt`, unos 740 KB en total). Cualquier otro rango sigue
viniendo de OpenFreeMap. Motivo: Safari registraba errores de «access control
checks» al cancelar peticiones de glyphs de otro dominio; desde el mismo origen
no pasa y se ahorra una conexión externa. Si se cambia de estilo
(`NEXT_PUBLIC_MAP_STYLE_URL`), la reescritura solo aplica a URLs de OpenFreeMap.
