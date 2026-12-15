# Producción con Workers separados: main, Pro y aux

Estado al 2026-12-14: todo está listo en el código de `test`. **Producción no cambia hasta que el dueño apruebe la promoción de `test` a `main`.** Esta página es la lista de verificación para ese día.

## Por qué

Si `test` se promoviera tal cual, producción construiría un solo Worker de unos 53 800 KiB (unos 11,3 MB gzip). El presupuesto de producción es 7 200 KiB gzip. Un Worker tan grande arranca un isolate nuevo en cada visita: alrededor de 1 s antes del primer byte.

Por eso producción usará la misma separación que `test`, ahora en tres Workers.

## Tamaños

Medición local con las banderas de producción (`PRO_ENABLED=false`, `PRO_ACCESS=admins`, listados y herramientas del asistente apagados), igual que el trabajo de CI «Production split dry run». Los números del primer dry run en CI se agregan en la sección «Medido en CI».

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

## Qué sirve cada Worker

| Worker | Rutas |
| --- | --- |
| Principal (`contratacr`) | Todo lo demás. Mantiene las rutas de zona actuales (`contratacr.com/*`, `www.contratacr.com/*`) y los crons. |
| Pro (`contratacr-pro`) | `/dashboard/pro…` y `/pro-preview…` (con o sin `/es` o `/en`), y `/_pro/*` (sus propios archivos de build). |
| Aux (`contratacr-aux`) | `/api/pro/*`; cualquier ruta que termine en `/opengraph-image` o `/twitter-image`; `/profesionales/<slug>/cv` y su enlace corto `/<slug>/cv`; `/api/jobs/applications/<id>/documento`. |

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

### Antes de aprobar (dueño)

1. En GitHub → Actions → «Cloudflare Compatibility», abra la última corrida de `test`. Confirme que el trabajo «Production split dry run (no deploy)» está en verde y anote los tres tamaños que muestra el resumen.
2. En Cloudflare, revise el permiso del token de producción. Vaya a *My Profile → API Tokens* y abra el token que está guardado como `CLOUDFLARE_API_TOKEN` en el environment `production` de GitHub. Debe tener **Account → Workers Scripts: Edit** en la cuenta del sitio.
   - Con ese permiso, CI crea `contratacr-pro` y `contratacr-aux` y les sube los secretos.
   - No necesita permisos de DNS ni de rutas de zona.
3. Solo si Pro (facturación electrónica) se va a usar en producción: en GitHub → *Settings → Environments → production → Secrets*, agregue `PRO_HACIENDA_CREDENTIALS_KEY` con un valor **nuevo**, no el de test. Si no se agrega, el despliegue no falla; esa función queda sin llave.
4. Decida si Pro se enciende en producción. Hoy el workflow despliega producción con `PRO_ENABLED=false` y `PRO_ACCESS=admins`.
   - Para abrir Pro solo a administradores hace falta un commit aparte que cambie `EFFECTIVE_PRO_ENABLED` para producción, con su OK.
   - La separación funciona igual con Pro apagado o encendido.

### Al aprobar (dueño)

5. Apruebe y haga el merge de `test` a `main`. Ese push corre «Cloudflare Compatibility» en `main` y despliega en el orden de arriba. Nadie más tiene que tocar Cloudflare.

### Después del despliegue (dueño, en el panel de Cloudflare)

6. En *Workers & Pages* deben aparecer `contratacr-pro` y `contratacr-aux`.
   - En cada uno, en *Settings → Domains & Routes*, no debe haber rutas y `workers.dev` debe estar desactivado.
7. En `contratacr`, en *Settings → Bindings*, deben estar `PRO_WORKER` → `contratacr-pro` y `AUX_WORKER` → `contratacr-aux`.
   - En *Settings → Domains & Routes* siguen `contratacr.com/*` y `www.contratacr.com/*`, sin cambios.
8. En `contratacr-pro` y `contratacr-aux`, en *Settings → Variables and Secrets*, deben estar los mismos secretos que en `contratacr`.
   - Si falta alguno porque el paso de CI falló, la corrida queda en rojo. Para corregirlo, vuelva a correr el workflow en `main`, o súbalo a mano en ese Worker con el mismo valor que tiene `contratacr`.
9. Pruebas en vivo, en el teléfono y en la computadora:
   - abra la portada y un perfil;
   - comparta un perfil por WhatsApp y confirme que la vista previa trae imagen, o abra `https://contratacr.com/opengraph-image`;
   - descargue el CV de un perfil que lo tenga;
   - inicie sesión y abra Mi panel.
   - Si Pro está encendido, abra «Administrar mi negocio» con una cuenta de administrador.

### Si algo sale mal (rollback)

10. En Cloudflare, vaya a `contratacr` → *Deployments*, elija la versión anterior y pulse *Rollback*. Desde una terminal con acceso es `npx wrangler rollback --name contratacr`.
    - La versión anterior es el Worker único de antes. Trae todas las rutas y no usa bindings, así que vuelve a servir todo.
    - `contratacr-pro` y `contratacr-aux` pueden quedarse: nadie les llega.
    - El próximo push a `main` volvería a desplegar la separación. Si hace falta frenarlo, revierta el commit de la promoción.

## Medido en CI

(Se completa con la primera corrida del trabajo «Production split dry run (no deploy)» en `test`.)

## Mantenimiento

- Una página o API nueva de Pro va bajo `/dashboard/pro`, `/pro-preview` o `/api/pro`. Si no, hay que actualizar en el mismo cambio `PRO_PATH`/`AUX_PATH` en `cloudflare-worker.js` y `scripts/cloudflare/select-worker-routes.mjs`.
- Un `opengraph-image` nuevo debe dejar `size`, `alt` y `contentType` como literales, o como `OG_TAMANO`/`OG_TIPO`. Si no, el script no puede escribir el stub y el build falla con un mensaje claro.
- Las suites locales (Pro Local, Regression) corren la app sin separar. La separación se prueba con:
  - el trabajo de dry run;
  - el paso «Split Workers (test): smoke the three Workers» en `test`;
  - el chequeo en vivo de producción.
