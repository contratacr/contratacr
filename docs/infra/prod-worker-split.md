# Producción con Workers separados: main, Pro y aux

> **24-dic-2026:** las imágenes sociales (`opengraph-image`) pasaron del Worker aux al Worker Pro, que tenía más de 1 600 KiB libres; el aux ya no alcanzaba (4 807 de 4 800 KiB). Donde este documento dice que las dibuja el aux, ahora es el Pro (`SOCIAL_IMAGE_PATH` en `cloudflare-worker.js`).

> **24-dic-2026, peso:** los tres Workers se suben minificados y el PDF del CV propio (`/api/cv/documento/<id>`) pasó al aux. Tamaños al día en «Peso»; las tablas de abajo son la historia.

Estado al 2026-12-14: todo está listo en el código de `test`. **Producción no cambia hasta que el dueño apruebe la promoción de `test` a `main`.** Esta página es la lista de verificación para ese día.

## Por qué

Si `test` se promoviera tal cual, producción construiría un solo Worker de unos 53 800 KiB (unos 11,3 MB gzip). El presupuesto de producción es 7 200 KiB gzip. Un Worker tan grande arranca un isolate nuevo en cada visita: alrededor de 1 s antes del primer byte.

Por eso producción usará la misma separación que `test`, ahora en tres Workers.

## Tamaños

Medición local con las banderas de producción (`PRO_ACCESS=admins`, listados y herramientas del asistente apagados), igual que el trabajo de CI «Production split dry run». Los números del primer dry run en CI se agregan en la sección «Medido en CI».

| Worker | Nombre en producción | gzip | Presupuesto | Margen |
| --- | --- | --- | --- | --- |
| Principal | `contratacr` | 6 424 KiB | 7 200 KiB | 776 KiB |
| Pro | `contratacr-pro` | 5 103 KiB | 6 900 KiB | 1 797 KiB |
| Aux | `contratacr-aux` | 4 381 KiB | 4 800 KiB | 419 KiB |

Con las banderas de test (Pro encendido para todos, listados encendidos) y con Pro encendido solo para administradores, los tres tamaños salen iguales, con diferencias de menos de 1 KiB.

Referencias:
- Antes de este cambio, con dos Workers: principal 7 582 KiB y Pro 6 826 KiB. El principal no cabía en 7 200.
- Producción hoy, en `main`, con un solo Worker: 6 855 KiB.
- Con un crecimiento de unos 20 KiB por día, el margen más chico (aux, 419 KiB) alcanza para unas tres semanas. Los presupuestos viven en `scripts/ci/worker-size-budget.json`. Subirlos requiere el OK de Isaac.

### Qué se recortó del Worker principal (7 582 → 6 424 KiB)

1. **Imágenes sociales.** Son los archivos `opengraph-image`, que generan la vista previa al compartir un enlace. Se fueron al Worker aux, y con ellas `@vercel/og`: `resvg.wasm` (518 KiB gzip), `yoga.wasm`, la fuente Geist y `index.edge.js`.
   - En el build del principal, cada archivo se reemplaza por un *stub* que conserva `size`, `alt` y `contentType`. Así las páginas siguen imprimiendo `og:image` con la misma dirección.
   - La imagen la dibuja el Worker aux.
2. **Los dos PDF del servidor**, que se fueron al aux junto con la versión Node de jspdf (unos 900 KiB sin comprimir):
   - el CV público, `/profesionales/<slug>/cv`;
   - el documento de una postulación, `/api/jobs/applications/<id>/documento`.

### Qué se recortó del Worker Pro (6 826 → 5 103 KiB)

`/api/pro/*`, que eran unas 280 rutas, pasó al Worker aux. El Worker Pro solo sirve las páginas del espacio Pro y sus archivos bajo `/_pro`.

## Peso (2026-12-28)

Medición local, con las banderas del «Production split dry run» y valores inventados (`wrangler deploy --dry-run`, gzip). Con las banderas de test sale igual, con 1 o 2 KiB de diferencia:

| Worker | 24-dic, antes | 24-dic, después | 28-dic, antes | 28-dic, después | Presupuesto |
| --- | --- | --- | --- | --- | --- |
| Principal | 7 205 KiB | 6 086 KiB | 7 161 KiB | 6 744 KiB | 7 200 KiB |
| Pro | 6 716 KiB | 6 175 KiB | 6 621 KiB | 6 491 KiB | 6 900 KiB |
| Aux | 4 079 KiB | 3 443 KiB | 4 809 KiB | 4 246 KiB | 4 800 KiB |

Del 28 de diciembre:

- **Rutas agrupadas**: ver abajo. Es lo que más ahorra.
- **`sharp` fuera de las construcciones separadas** (`next.config.ts`): no carga en Cloudflare. En `next dev` sigue igual.
- **`canvg`, `html2canvas` y `dompurify` fuera del aux**: jspdf solo los pide para dibujar HTML o SVG, y los PDF del servidor no lo hacen.
- **El PDF de las cotizaciones** (`src/lib/quote-pdf.ts`) se hace en el navegador, pero llevaba otra copia de los textos en los dos idiomas a las páginas del servidor.

Del 24 de diciembre:

- **`"minify": true` en los tres `wrangler*.jsonc`** (unos 830 KiB menos en el principal). OpenNext ya entregaba el código sin espacios, pero al subirlo wrangler lo volvía a escribir con espacios y saltos de línea. Los nombres de funciones y clases se conservan (`keep_names`, valor de fábrica). En los registros de error, la línea y la columna son las del archivo minificado. Si algo fallara solo en Cloudflare, se quita esa línea y se vuelve a publicar.
- **`/api/cv/documento/<id>` al aux** (unos 290 KiB menos en el principal). Era la única ruta del principal que cargaba la versión Node de jspdf; el aux ya la tenía por los otros dos PDF.

### Rutas agrupadas (2026-12-28)

Next escribe unos 7 KiB propios por cada `route.ts`, y Turbopack repite los módulos compartidos en los archivos de muchas rutas. Con 289 rutas en `/api/pro` eso llegaba a unos 300 KiB gzip del aux, y con 126 en `/api` a unos 350 del principal. `scripts/cloudflare/group-api-routes.mjs` corre dentro de `npm run cloudflare:build`, solo en la construcción de un Worker separado (nunca en `next dev`, en el código del repositorio ni en una construcción sin separar):

- cambia el nombre de esos archivos a `ruta.ts`, en la misma carpeta y con el mismo código, y escribe una sola ruta `[...ruta]` por carpeta (`/api/pro` en el aux, `/api` en el principal) que carga la que se pidió: solo se ejecuta esa. En `/api/pro` con `import()`; en `/api` del principal con `require()` (desde el 2026-12-30: con `import()` Turbopack repetía los módulos compartidos y el principal pasaba su tope; bajó de 7 215 a 7 021 KiB). Todo `/api` queda en un solo archivo que se carga la primera vez que se usa: mirar en test el tiempo de CPU del primer pedido;
- direcciones, métodos, 405, `HEAD` y `OPTIONS` contestan igual (`tests/ci/group-api-routes.test.mjs`). Una dirección que no existe devuelve 404 sin cuerpo en vez de la página 404 de Next;
- la dirección se compara tal como llegó, sin decodificar: es el mismo texto que revisa el middleware;
- no toca las rutas con `[parámetro]`, con ajustes propios (`dynamic`, `maxDuration`); las que otro módulo importa entran, y se corrige esa importación. Una ruta nueva no necesita nada: entra sola;
- en el aux, las rutas que solo están para que el asistente llame su código (`AUX_SHARED`) quedan como módulos: el principal nunca se las reenvía.

Las carpetas que se agrupan están en `GROUPS`. En los registros, la ruta de un error es `/api/pro/[...ruta]` o `/api/[...ruta]`; el archivo de origen sigue en la traza.

**El asistente (2026-12-29).** `/api/asistente` y lo que cuelga de ella (`frase`, `voz`, `lectura`) son otra ruta única del aux (`TOGETHER`), que carga con `require()` dentro del manejador y no con `import()`: Turbopack escribe cada `import()`, o cada ruta, con su propia copia de lo que usa, y `/api/asistente/frase` sola llevaba una segunda copia de los reconocedores del asistente. El aux bajó de 4 805 a 4 535 KiB. Solo se ejecuta la ruta que se pidió. Una ruta nueva de esa carpeta con `[parámetro]` o ajustes propios detiene la construcción con un aviso.

### Ver qué ocupa el espacio

Después de `npm run cloudflare:build`, en una **copia desechable** (el script de selección borra archivos):

```
node scripts/ci/worker-size-report.mjs [carpeta de la construcción] [filas]
```

Lista las bibliotecas, las carpetas y los archivos más grandes, y los que se repiten en muchas rutas. El gzip por archivo es aproximado; el que cuenta es la línea «Total Upload» de `wrangler deploy --dry-run`.

Lo que queda en el principal, por si hace falta más espacio:
- Cada página, y cada ruta que no se agrupa, suma unos 7 KiB (3 gzip) propios de Next, aunque no haga nada.
- `cloudinary` con `lodash`: unos 58 KiB gzip. Los usan `/api/upload`, borrar la cuenta y dos rutas de administración; salen solo si se mueven todas juntas.
- `zod`, el cliente de Supabase y los textos de `messages/` están entre 2 y 4 veces, porque Next arma por separado páginas, rutas y middleware.

## Qué sirve cada Worker

| Worker | Rutas |
| --- | --- |
| Principal (`contratacr`) | Todo lo demás. Mantiene las rutas de zona actuales (`contratacr.com/*`, `www.contratacr.com/*`) y los crons. |
| Pro (`contratacr-pro`) | `/dashboard/pro…` y `/pro-preview…` (con o sin `/es` o `/en`), y `/_pro/*` (sus propios archivos de build). |
| Aux (`contratacr-aux`) | `/api/pro/*`; `/api/asistente` y `/api/ai-assistant` (el asistente único reutiliza la respuesta guiada en el mismo proceso); cualquier ruta que termine en `/opengraph-image` o `/twitter-image`; `/profesionales/<slug>/cv` y su enlace corto `/<slug>/cv`; `/api/jobs/applications/<id>/documento`; `/api/direct-chat/voz` (subir y escuchar notas de voz del chat, R2 privado); `/api/cv/documento/<id>` (PDF del CV o la carta propios); y las de «Reparto entre Workers» en `tiempo-real-do.md`. |

El principal reenvía esas rutas por **service bindings** (`PRO_WORKER`, `AUX_WORKER`). Ver `PRO_PATH`, `AUX_PATH` e `isAuxPath` en `cloudflare-worker.js`.

Se probó en local, con `wrangler dev` y los bindings, sin Playwright: a través del Worker principal, `/opengraph-image` devuelve el PNG del aux, el CV y `/api/pro` responden desde el aux, `/_pro/...` responde 200 desde Pro y las páginas públicas renderizan.

- Pro y aux no tienen rutas de zona, DNS ni `workers.dev`.
- Las cookies de sesión se comparten porque todo pasa por el mismo host.
- Cambiar de un Worker a otro es una carga de página completa.

## Lo que producción necesita

**Nombres:**
- `contratacr`, que ya existe;
- `contratacr-pro`, que es nuevo;
- `contratacr-aux`, que es nuevo.

CI crea los dos nuevos en el primer despliegue con `wrangler deploy`.

**Rutas y DNS:** ninguna ruta ni registro nuevo. `contratacr.com/*` y `www.contratacr.com/*` siguen apuntando a `contratacr`.

**Bindings:** salen de `wrangler.jsonc`, `wrangler.pro.jsonc` y `wrangler.aux.jsonc`.

- Los tres Workers:
  - `ASSETS`, que son sus propios archivos estáticos;
  - `AI`;
  - R2 `NEXT_INC_CACHE_R2_BUCKET` → `contratacr-next-cache`. Las claves llevan el id de cada build, así que no se mezclan.
  - R2 `PLACE_PHOTOS` → `contratacr-place-photos`;
  - D1 `PADRON_D1` → `contratacr-padron`, el padrón;
  - vars `DIR_ENABLED`, `PRO_ENABLED`, `PRO_ACCESS`, `EMAIL_PROVIDER`. El despliegue las sobrescribe con `--var`.
- Solo `contratacr`:
  - service bindings `PRO_WORKER` → `contratacr-pro` y `AUX_WORKER` → `contratacr-aux`. El workflow los agrega a la copia del runner; el `wrangler.jsonc` del repositorio no los tiene.
  - el cron `* * * * *`.

**Secretos:** los mismos 40 en los tres Workers. CI los sube con `wrangler secret bulk` desde el environment `production` de GitHub, y sube solo los que existen ahí:

`NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY`, `NEXT_PUBLIC_APP_URL`, `NEXT_PUBLIC_GOOGLE_MAPS_API_KEY`, `NEXT_PUBLIC_GOOGLE_CLIENT_ID`, `NEXT_PUBLIC_GOOGLE_IOS_CLIENT_ID`, `NEXT_PUBLIC_GOOGLE_IDENTITY_ORIGINS`, `NEXT_PUBLIC_FACEBOOK_APP_ID`, `NEXT_PUBLIC_META_PIXEL_ID`, `SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY`, `PADRON_DATABASE_URL`, `R2_ENDPOINT`, `R2_ACCESS_KEY_ID`, `R2_SECRET_ACCESS_KEY`, `R2_BUCKET`, `R2_PUBLIC_BASE_URL`, `CLOUDINARY_CLOUD_NAME`, `CLOUDINARY_API_KEY`, `CLOUDINARY_API_SECRET`, `CRON_SECRET`, `GOOGLE_TRANSLATE_API_KEY`, `PUSH_DELIVERY_ENABLED`, `BREVO_WEBHOOK_SECRET`, `FIREBASE_PROJECT_ID`, `FIREBASE_CLIENT_EMAIL`, `FIREBASE_PRIVATE_KEY`, `BREVO_API_KEY`, `WHATSAPP_CLOUD_TOKEN`, `WHATSAPP_PHONE_NUMBER_ID`, `PUSH_WORKER_SECRET`, `META_CAPI_ENABLED`, `META_CAPI_ACCESS_TOKEN`, `META_GRAPH_API_VERSION`, `META_CAPI_TEST_EVENT_CODE`, `EMAIL_MODE`, `DIR_CLAIM_OTP_PEPPER`, `DIR_VISITOR_PEPPER`, `RATE_LIMIT_PEPPER`, `PRO_HACIENDA_CREDENTIALS_KEY`.

`PRO_HACIENDA_CREDENTIALS_KEY` hoy existe solo en el environment `test`.

**Orden de despliegue** (`cloudflare-compatibility.yml`, push a `main`):
1. Construir los tres Workers y revisar cada presupuesto (`production`, `production-pro`, `production-aux`). Si alguno se pasa, no se despliega nada.
2. Preparar el archivo de secretos.
3. Desplegar `contratacr-pro` y subirle los secretos.
4. Desplegar `contratacr-aux` y subirle los secretos.
5. Desplegar `contratacr`, ya con los bindings a los dos anteriores, y subirle los secretos.
6. Chequeo en vivo, de solo lectura:
   - `https://contratacr.com/` responde 200;
   - un archivo `/_pro/_next/...` responde 200, lo que prueba el binding a Pro;
   - `https://contratacr.com/opengraph-image` es un PNG, lo que prueba el binding a aux.

## Cómo está protegido

- `EFFECTIVE_SPLIT` se enciende en dos casos y en ningún otro:
  - para el Worker de test, `contratacr-preview`;
  - para `contratacr` con destino `production`, **y solo si la corrida es de la rama `main`** (`github.ref == refs/heads/main`). Nada que se lance desde `test`, sea push o workflow_dispatch, puede construir ni desplegar los Workers de producción.
- Los nombres `contratacr-pro` y `contratacr-aux` solo se usan cuando el destino es `production`.
- El trabajo **«Production split dry run (no deploy)»** corre en cada push a `test`:
  - construye los tres Workers de producción con las banderas, los nombres y los bindings de producción;
  - prueba las páginas públicas en el runtime de Workers;
  - revisa los tres presupuestos con `wrangler deploy --dry-run`.
  - No usa token de Cloudflare, secretos ni environment de GitHub.
  - Si falla, `test` no se puede promover tal cual.

## Lista para el día de la promoción

### Qué hace CI solo (push a `main`, sin pasos a mano)

`cloudflare-compatibility.yml` en `main` hace todo esto, en este orden:

1. Construye los tres Workers y revisa sus presupuestos. Si uno se pasa, no despliega nada.
2. Crea o actualiza `contratacr-pro` y `contratacr-aux` con `wrangler deploy`. El primer despliegue crea el Worker.
3. Copia a cada uno los secretos del environment `production` de GitHub, con `wrangler secret bulk` desde un archivo temporal del runner (permisos 600). Los valores nunca se imprimen en el log y GitHub los enmascara.
4. Despliega `contratacr` con los service bindings `PRO_WORKER` y `AUX_WORKER`, y le copia los mismos secretos.
5. Hace el chequeo en vivo.

**No hay rutas que crear.** Pro y aux no tienen rutas de zona ni DNS: el principal les pasa las peticiones por binding. Las rutas `contratacr.com/*` y `www.contratacr.com/*` ya existen y siguen en `contratacr`.

**Si algo falla, producción queda como estaba.** Los Workers nuevos y sus secretos van antes que el principal. Si falta un permiso o falla un secreto, la corrida se detiene antes de tocar `contratacr` y producción sigue con el Worker único de hoy.

### Pasos a mano: solo lo que CI no puede hacer

Paso 1 es obligatorio. Los pasos 2 y 3 son decisiones o valores que solo tiene el dueño.

1. **Permiso del token de Cloudflare (obligatorio, revisar una vez).** CI no puede darse permisos a sí mismo.
   - Ruta: panel de Cloudflare → ícono de perfil (arriba a la derecha) → *My Profile* → *API Tokens*.
   - Abra el token que está guardado como `CLOUDFLARE_API_TOKEN` en GitHub → repositorio `contratacr/contratacr` → *Settings* → *Environments* → `production` → *Environment secrets*.
   - Pulse *Edit* en ese token y revise *Permissions*: debe tener **Account · Workers Scripts · Edit**. En *Account Resources* debe estar incluida la cuenta del sitio.
   - Es el mismo permiso con el que ya despliega `contratacr`, así que lo más probable es que ya esté. No hace falta ningún permiso de DNS ni de *Workers Routes*.
   - Si falta, la corrida falla en «Split Workers: deploy the Pro Worker and its secrets» con un error de autorización y producción no cambia. Agregue el permiso y vuelva a correr el workflow: *Actions → Cloudflare Compatibility → la corrida de `main` → Re-run all jobs*.
2. **Solo si Pro (facturación electrónica) se va a usar en producción:** cree el secreto `PRO_HACIENDA_CREDENTIALS_KEY` con un valor **nuevo**, no el de test.
   - Ruta: GitHub → *Settings* → *Environments* → `production` → *Add environment secret*.
   - CI lo copia a los tres Workers en el siguiente despliegue.
   - Si no se crea, nada falla: esa función queda sin llave.
3. **Pro en producción (decidido por Isaac el 2026-12-14):** se activa solo para cuentas de administrador. El workflow despliega producción con `PRO_ENABLED=true` y `PRO_ACCESS=admins`. Los listados de vehículos e inmuebles y las herramientas de directorio del asistente siguen apagados (`EFFECTIVE_LISTINGS_ENABLED`). Con Pro encendido, los crons de resumen Pro y de recordatorios de cita también corren en producción. No hay nada que hacer a mano.

### Antes de aprobar

4. En GitHub → *Actions* → «Cloudflare Compatibility», abra la última corrida de `test`. Confirme que el trabajo «Production split dry run (no deploy)» está en verde.

### Aprobar

5. Haga el merge de `test` a `main`. CI despliega solo. Revise que la corrida de `main` termine en verde, incluido el paso «Split Workers (production): live check of the three Workers».

### Revisión opcional después (solo lectura)

6. Panel de Cloudflare → *Workers & Pages*: aparecen `contratacr-pro` y `contratacr-aux`. En cada uno, en *Settings* → *Domains & Routes*, no hay rutas y `workers.dev` está desactivado.
7. *Workers & Pages* → `contratacr` → *Settings* → *Bindings*: `PRO_WORKER` → `contratacr-pro` y `AUX_WORKER` → `contratacr-aux`.
8. *Workers & Pages* → `contratacr-pro` (y `contratacr-aux`) → *Settings* → *Variables and Secrets*: los mismos nombres de secretos que `contratacr`.
9. Pruebas en vivo, en el teléfono y en la computadora:
   - abra la portada y un perfil;
   - comparta un perfil por WhatsApp y confirme que trae imagen;
   - descargue un CV;
   - inicie sesión y abra Mi panel;
   - si Pro está encendido, abra «Mi negocio» con una cuenta de administrador.

### Si algo sale mal (rollback)

10. Vuelva a la versión anterior de `contratacr`. Ruta: *Workers & Pages* → `contratacr` → *Deployments* → la versión anterior → *Rollback*. Desde una terminal es `npx wrangler rollback --name contratacr`.
    - Esa versión es el Worker único de antes. Trae todas las rutas y no usa bindings, así que vuelve a servir todo.
    - `contratacr-pro` y `contratacr-aux` pueden quedarse: nadie les llega.
    - El siguiente push a `main` vuelve a desplegar la separación. Para frenarlo, revierta el commit de la promoción.

## Medido en CI

Cloudflare Compatibility, corrida 49440064789 (commit `8cd8e27da`, 2026-12-14), trabajo «Production split dry run (no deploy)», en verde:

| Worker | Subida | gzip | Presupuesto |
| --- | --- | --- | --- |
| `contratacr` | 31 947 KiB | 6 428 KiB | 7 200 KiB |
| `contratacr-pro` | 22 797 KiB | 5 107 KiB | 6 900 KiB |
| `contratacr-aux` | 20 388 KiB | 4 371 KiB | 4 800 KiB |

En el runtime de Workers, las páginas públicas del Worker principal también pasaron: /solicitudes, /empleos y /promociones (en español y en inglés), /profesionales y /login.

Test en vivo después de esa corrida (curl, 2026-12-14). Ese mismo despliegue creó `contratacr-aux-preview`.
- Principal: `/` (200) y `/dashboard/profesional`.
- Pro: `/dashboard/pro` y `/en/dashboard/pro`.
- Aux: `/api/pro/access` (401), `/opengraph-image` y `/es/solicitudes/opengraph-image` (PNG) y `/api/jobs/applications/x/documento` (404 JSON).

La corrida quedó en rojo solo en el paso «place pages answer on the live site». Fueron tiempos de espera de la base de test (`supabase-timeout`), que hoy está limitada; no es por la separación.

## Mantenimiento

- `tests/ci/worker-routes.test.mjs` corre el script de selección sobre una copia y compara: cada dirección va a un Worker que tiene su ruta, el principal no guarda rutas ajenas y ninguna suya carga la versión Node de jspdf.
- Una página o API nueva de Pro va bajo `/dashboard/pro`, `/pro-preview` o `/api/pro`. Si no, hay que actualizar en el mismo cambio `PRO_PATH`/`AUX_PATH` en `cloudflare-worker.js` y `scripts/cloudflare/select-worker-routes.mjs`.
- Un `opengraph-image` nuevo debe dejar `size`, `alt` y `contentType` como literales, o como `OG_TAMANO`/`OG_TIPO`. Si no, el script no puede escribir el stub y el build falla con un mensaje claro.
- Las suites locales (Pro Local, Regression) corren la app sin separar. La separación se prueba con:
  - el trabajo de dry run;
  - el paso «Split Workers (test): smoke the three Workers» en `test`;
  - el chequeo en vivo de producción.

## Contador en vivo ("Usando la app ahora")

Cuántas personas usan el sitio en este momento, en `/admin`. Apagado hasta poner la variable `EN_VIVO=on` en el ambiente de GitHub (`test` o `production`).

- **Cómo cuenta:** `cloudflare-worker.js` anota cada página abierta (documento o navegación dentro de la app) después de responder (`src/lib/en-vivo/anotar.ts`), junta 5 segundos por isolate y manda el grupo a un solo Durable Object. No usa Supabase.
- **Worker aparte:** `contratacr-en-vivo` (`contratacr-en-vivo-preview` en test), con `wrangler.en-vivo.jsonc`. Así el principal no lleva migraciones de Durable Objects, que impiden volver a una versión anterior, y publicar el sitio no reinicia la cuenta. El workflow lo despliega solo si cambió su código. Si ese paso falla, el sitio sale igual, sin el binding.
- **Privacidad:** la red y el navegador viajan en memoria hasta el Durable Object, que guarda un hash con sal al azar, máximo 30 minutos y solo en memoria. En disco queda una única marca: "se durmió sin nadie".
- **Límites:** quien lee la misma página más de 5 minutos sale de "ahora"; una navegación que ya estaba precargada completa no llega al Worker; dos personas con la misma red e igual navegador cuentan como una; cambiar de wifi a datos cuenta como dos. No cuenta bots conocidos ni navegadores marcados como de administrador.
- **Reinicio:** si Cloudflare reinicia el objeto, la pantalla dice desde qué hora cuenta y muestra "—" en vez de 0 hasta saberlo.
- **Desde una terminal**, con el secreto de mantenimiento (de 20 caracteres o más), leído de un archivo para que no quede en el historial: `curl -s -H @archivo-con-la-cookie https://contratacr.com/api/admin/en-vivo`, donde el archivo tiene `Cookie: ccr_bypass=<secreto>`.
- **Encender:** poner la variable y desplegar otra vez. **Apagar:** quitarla y desplegar; el Worker del contador queda sin uso y se puede borrar después.

## Límites de uso en Durable Objects

Apagado hasta poner la variable `RATE_LIMIT_DO=on` en el ambiente de GitHub. Un Worker aparte, `contratacr-limites` (`contratacr-limites-preview` en test), se publica antes que los otros tres y los tres se conectan a él con el binding `LIMITES`. Si ese paso falla, ninguno se conecta y los límites siguen en Postgres. Cómo encender, apagar y qué pasa si falla: `docs/pro/rate-limits.md`.
