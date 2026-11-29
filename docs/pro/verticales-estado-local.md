# Verticales: estado por ronda (vehículos, bienes raíces, precios, asistente)

Revisión: 2026-11-29, contra la rama `test`. Ejecución de referencia con las banderas encendidas: [46233264777](https://github.com/contratacr/contratacr/actions/runs/46233264777) (`pro-dir-listings` 4 pruebas y `pro-dir-assistant` [es/en] verdes en Chromium escritorio y móvil). Plan: [directory-plan-local.md](directory-plan-local.md). Esta es la sección "Verticales" del [registro frente a Yelp](yelp-parity-register-local.md); mismos estados: **V** verificado con una prueba E2E verde en CI citada; **P** parcial (código o recorrido menor, o falta la prueba verde); **F** falta implementación; **E** depende además de un abogado, una licencia o un tercero. Nada de esto está en producción.

## Banderas (por qué cada cosa está encendida o apagada en test)

| Bandera | Test (`contratacr-preview`) | Producción | Notas |
|---|---|---|---|
| `DIR_ENABLED` | encendida (`wrangler.jsonc`) | encendida en `vars`, pero `main` no tiene el código del directorio (revertido 2026-11-19) | Directorio completo: secciones, `/precios`, `/gasolineras`, menús, reportes. |
| `DIRECTORY_LISTINGS_ENABLED` | **encendida desde 2026-11-28** (`cloudflare-compatibility.yml`, misma expresión que `PRO_ENABLED`) | apagada (sin poner) | Antes: apagada por decisión del dueño (2026-11-16) **y** la API y el inventario Pro bloqueados además a `NODE_ENV==='development'`, así que en test respondían 404 aunque se encendiera. Ese candado se quitó: la bandera sola decide. |
| `DIR_ASSISTANT_TOOLS_ENABLED` (nueva) | **encendida desde 2026-11-28** | apagada | Antes: `NODE_ENV==='development'` fijo; el asistente de test nunca usaba las herramientas del directorio. Producción sigue apagada hasta que el dueño lo decida (el límite de frecuencia ya está en base de datos). |
| `PRO_ENABLED` | encendida | apagada | El inventario Pro vive bajo `/dashboard/pro`. |

La CI Pro (`pro-local-regression.yml`) compila con las mismas banderas que test, así que las pruebas de anuncios y del asistente ya corren completas en lugar de su rama "apagado".

## Estado por ronda

| Ronda | Antes (2026-11-28, `47111b26a`) | Después | Evidencia / brecha |
|---|---|---|---|
| V1 anuncios + catálogo | P | V | Migración 310 (`dir_listings`, `dir_listing_vehicle`, catálogo `ref_vehicle_makes/models` de la 275, 394 modelos), `listing-schemas.ts`. Aplicada en test. En CI solo corría la prueba "flag OFF"; desde `5d5eb0923` corren `V/R: public listings…` y `V2…` de `pro-dir-listings`. |
| V2 inventario Pro Autos | P | V | `/dashboard/pro/inventario/vehiculos`, `/api/pro/dir-listings`, módulo `auto_inventory` (edición Autos). Desde 2026-11-29 Pro › Edición de Pro muestra la tarjeta "Inventario de vehículos/propiedades" con "Abrir inventario" (prueba V2 de `pro-dir-listings`, CI [46242635387](https://github.com/contratacr/contratacr/actions/runs/46242635387)). |
| V3 fotos y antifraude | F | V | Antes: la base exigía 4 fotos para publicar, pero el editor decía "La carga de fotos llega pronto" y no había lector público del bucket privado: **ningún anuncio podía publicarse desde la interfaz**. Ahora: `listing-photos.tsx` (variantes 1600/800/320 hechas en el navegador, quitar, portada), `/api/pro/dir-listing-photos` sin candado de desarrollo, `/api/anuncios/foto/<id>` (solo si el anuncio es público; el vendedor ve sus borradores). Antifraude (sha256 repetido, precio atípico, 3 reportes) ya estaba en SQL. |
| V4 páginas públicas | P | V | `/vehiculos`, `/vehiculos/v/<slug>-<código>` con galería real (antes sin fotos). Placa y VIN nunca públicos. |
| V5 solicitudes y prueba de manejo | F | V | Antes: "Me interesa" y "Agendar prueba de manejo" llevaban a `…/solicitar`, que no existía (404). Ahora: migración `590_dir_listing_requests.sql`, `/api/anuncios/<código>/solicitud`, páginas `…/solicitar?accion=interes|prueba|visita` (ES/EN, requiere sesión), bandeja "Solicitudes" en el inventario (`/api/pro/dir-listing-requests`, vista/cerrar). Desde 2026-11-29 (migración 598) el vendedor recibe un aviso dentro de la aplicación (`dir_listing_request_received`, sin push, correo ni SMS; probado en CI [46242635387](https://github.com/contratacr/contratacr/actions/runs/46242635387); en test hace falta aplicar la 598). |
| V6 particulares | P | V | 2026-11-29: una persona **sin Pro** usa el mismo inventario como particular (`/api/pro/dir-listings` ya no exige el módulo para anuncios privados sin ficha; los negocios sí). Topes del SQL: 2 activos por vertical (borradores incluidos), luego `listing_limit_private`. Prueba `pro-dir-listings` "V6/R1/R2/R3…", CI [46242635387](https://github.com/contratacr/contratacr/actions/runs/46242635387). |
| V7 calculadora y métricas | P | V + E | 2026-11-29, migración 599: la agencia declara en el inventario ("Financiamiento que ofrece") quién financia (propio o banco/financiera con su nombre), tasa, plazo y prima; todo dice "declarado por el vendedor" y la calculadora del anuncio nombra al banco. Métricas por anuncio en el inventario (últimos 30 días): vistas (una por dispositivo y día, nunca bots, rastreadores, navegadores automatizados ni el vendedor; solo contadores), solicitudes por tipo y guardados ("Guardar" en la ficha; aparecen en Mi panel › Guardados). Prueba `pro-dir-listings` "V7…", CI [46278125849](https://github.com/contratacr/contratacr/actions/runs/46278125849). **E**: texto de la calculadora y del financiamiento (abogado). |
| R1 inmuebles públicos (ubicación difuminada) | P | V | `/inmuebles`, `/inmuebles/i/<slug>-<código>`: coordenadas difuminadas 305–495 m, plano y folio nunca públicos, aviso de alquiler; galería real y "Agendar visita". |
| R2 Pro inmobiliaria | P | V | `/dashboard/pro/inventario/inmuebles`, módulo `property_inventory`. La edición Bienes raíces se puede elegir donde los anuncios están encendidos (test). Asignar agente: solo miembros del equipo Pro del dueño de la ficha (otro → `listing_agent_not_member`). Prueba `pro-dir-listings` "V6/R1/R2/R3…", CI [46242635387](https://github.com/contratacr/contratacr/actions/runs/46242635387). |
| R3 particulares y alquiler (avisos antiestafa) | P + E | V + E | Particulares como V6. Aviso de alquiler en la ficha y en el formulario de visita ("Nunca pague ni deposite antes de ver…"), mensajes sin enlaces. Prueba de la visita: "V6/R1/R2/R3…", CI [46242635387](https://github.com/contratacr/contratacr/actions/runs/46242635387). **E**: texto del aviso antiestafa y reglas de corretaje (abogado). |
| P1 núcleo + combustibles ARESEP | V + E | V + E | Migración 276; `/gasolineras` en test muestra el precio nacional con la resolución RE-0059-IE-2026. CI 46170673728 `pro-dir-price-filters` "fuel stations have no price filter nor price sort (national ARESEP price)". **E**: licencia de reutilización de datos ARESEP por confirmar; la transcripción desde La Gaceta es manual (`import-aresep-fuel.mjs`). |
| P2 menús | V | V | Migración 280; CI 46170673728 `pro-dir-menu` "P2: menu editor, drafts hidden until published, final price public" y `pro-dir-price-filters` (precio típico de restaurantes). **E** solo para el texto de IVA + servicio si el abogado lo pide. |
| P3 farmacias/supermercados por GTIN + MEIC | V (código) + E (datos) | V + E | Migración 279, `/precios`; CI 46170673728 `pro-dir-prices-compare` "P3: price comparison, neutral order, sources and Rx never shown [es/en]". Sin datos reales: **E** licencia MEIC (no hay archivo descargable ni términos de reutilización), uso público de GTIN (GS1) y precios de venta libre en farmacias (Decreto 36868-S / 39983-S). Medicamentos con receta: nunca, bloqueado en SQL. |
| P4 reportes de usuarios | V | V | `/api/lugar/<slug>/precios/reporte`; CI 46170673728 `pro-dir-prices-report` "M1: user price report, Rx refused, confirmation by a second person [es/en]". |
| A1 asistente nivel 0 | P | V | `assistant-tools.ts` (planificador determinista, sin modelo), conectado a `/api/ai-assistant`. Antes solo en desarrollo; la prueba en CI solo comprobaba la rama "sin herramientas". Ahora `DIR_ASSISTANT_TOOLS_ENABLED` y la prueba sigue la bandera. |
| A2 herramientas sobre las mismas RPC | P | V | `DIRECTORY_TOOLS` (JSON schema) y el ejecutor sobre `dir_search`, `dir_place_public`, `public_price_search/compare`; orden neutral, receta rechazada antes de consultar. Límite de frecuencia: ya en base de datos (`app_rate_limit_take`, migración 269): `ai-assistant` 20/min por IP y, desde 2026-11-29, `ai-assistant-directory` 10/min y 200/día solo para preguntas del directorio (si se pasa, responde el asistente normal). **E**: texto de rechazo de salud (abogado). |

## Qué queda como E (abogado o licencia) y por qué

- **Placa y VIN públicos**: privados hasta criterio legal (protección de datos, Ley 8968).
- **Plano catastrado y folio real verificados**: requiere consulta al Registro Nacional y criterio legal.
- **Precio en dólares** (Ley 7472) y aviso del tipo de cambio usado.
- **Calculadora de cuota y financiamiento declarado** (V7): publicidad de crédito.
- **Avisos antiestafa y corretaje** (R3).
- **Datos MEIC** (P3): no hay licencia publicada; pedir permiso escrito. No usar la API interna de MiMejorCompraCR.
- **GTIN/GS1** como identificador público.
- **Precios de venta libre en farmacias** (Decreto 36868-S / 39983-S) y texto del aviso.
- **Licencia de datos ARESEP** (P1) por confirmar; la atribución ya es visible.
- **Asistente y salud**: el texto de rechazo de medicamentos con receta.

## Cómo se mantiene

Las filas V de vehículos, inmuebles y asistente citan [46233264777](https://github.com/contratacr/contratacr/actions/runs/46233264777). Cada cambio visible se anota en `docs/testing-notes.md`, sección 14.
