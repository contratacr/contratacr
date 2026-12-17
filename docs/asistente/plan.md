# Asistente único de ContrataCR («super IA»)

Estado: 2026-12-16. Hay un esqueleto en test. Producción (`main`) no cambia.

## 1. Lo que existe hoy (auditoría)

| Superficie | Dónde | Modelo | Qué hace | Qué no hace |
|---|---|---|---|---|
| Asistente público (concierge flotante) | `src/components/landing/ai-concierge.tsx` → `/api/ai-assistant` | `@cf/meta/llama-3.1-8b-instruct-fp8-fast`, solo como último recurso | Busca profesionales (catálogo + zonas, sin modelo), responde preguntas del producto (`PRODUCT_INTENTS`), lleva a publicar solicitud con servicio y zona ya puestos, registro, login, soporte. Al modelo solo le llegan **temas fijos** (`assistantExternalTopics`), nunca el texto de la persona. | No crea nada. No sirve en la web: la ruta da **404 si `platform !== "native"`**, y el botón flotante solo se muestra en la app nativa. |
| Pantalla `/asistente` (pestaña «Asistente», solo con `DIR_ENABLED`, test) | `src/components/directory/assistant-screen.tsx` (usa `useAssistantChat`) | igual | Lo mismo, y además las herramientas de directorio (lugares, detalle y comparación de precios, `src/lib/directory/assistant-tools*.ts`), planeadas sin modelo. | **En la web de test responde «error»**: manda `platform:"web"` y la ruta da 404. Tiene un **micrófono** (línea 314). La regla «sin micrófono» habla de la búsqueda: hay que confirmarlo con Isaac. `voice-button.tsx` no se usa en ningún lado. |
| Asistente de Pro («Mi negocio») | `src/lib/pro/assistant/{core,model}.ts`, `/api/pro/assistant`, `src/components/pro/assistant/*` | `@cf/zai-org/glm-4.7-flash` sin razonamiento (`PRO_ASSISTANT_WORKERS_MODEL`). Anthropic opcional con `PRO_ASSISTANT_PROVIDER=anthropic`. | Herramientas `crear_cliente`, `anotar_en_proyecto`, `crear_tarea` y `preguntar`. Proponer → tarjetas → «Confirmar» → RPC con `p_actor`. Necesita la autorización de IA (Cloudflare), tiene tope diario global de 300 y solo entra quien pasa `PRO_ACCESS=admins`. | No hace cotizaciones, citas, facturas, estado del trabajo ni WhatsApp. No existe en `main`. |
| Funciones de IA de Pro (borradores) | `src/lib/pro/ai/{service,adapters,features}.ts` | Anthropic o simulado (`providerSecrets('ai')`), **no** Workers AI | quote_line, quote_scope, contract_*, daily_log, client_update, proposal_intro, change_order, takeoff, gastos, reuniones | — |
| CV | `src/lib/cv/ia.ts`, `ia-servidor.ts` | `@cf/deepseek-ai/deepseek-v4.1-flash-1017` | Mejora el texto del currículum | — |

Diferencias entre `main` y test: en `main` no hay nada de Pro, ni herramientas de directorio, ni horario «atiende hoy», y las respuestas preparadas todavía tratan de «tú» (en test ya están en «usted»). Las dos usan llama-3.1-8b como último recurso.

OpenAI: los Workers `contratacr` y `contratacr-preview` todavía tienen los secretos `OPENAI_API_KEY` y `OPENAI_MODEL`, pero ningún código de `main` ni de test los lee. `src/lib/admin/reports.ts` solo reconoce visitas que llegan desde chatgpt.com. **Recomendación:** borrar los dos secretos (en producción, con el OK de Isaac). La transcripción de Pro (`OpenAiCompatibleTranscriber`) usa sus propias claves `PRO_TRANSCRIPTION_*`.

Reglas de Isaac: el asistente público es gratis y no pide sesión (cumple). «Usted»: se corrigió «Usa el botón» por «Use el botón» en `/api/ai-assistant`. Micrófono: vea la fila de `/asistente`.

## 2. Diseño: un cerebro, un registro de herramientas

```
src/lib/asistente/
  types.ts        interfaz AssistantTool, ToolContext, ToolResult, ConfirmCard (solo tipos)
  define.ts       defineTool(), params(), texto(), textoObligatorio(), pendiente()
  registry.ts     ALL_TOOLS (una línea por herramienta), allows(), toolsFor(), workersAiTools(),
                  parseCalls(), proposeCall(), applyConfirmed()  ← única puerta de escritura
  router.ts       classifyIntent() por reglas, chooseModel(), systemPrompt(), routeAndExtract()
  tools/buscar/   buscar_profesionales, buscar_negocios, buscar_empleos, buscar_solicitudes, buscar_promociones
  tools/crear/    crear_solicitud, ayuda_registro, configurar_perfil, agregar_servicio, publicar_empleo,
                  redactar_cv, redactar_carta, redactar_resena
  tools/negocio/  crear_cliente, crear_cotizacion, crear_cita, crear_factura, actualizar_trabajo,
                  crear_proyecto, anotar_en_proyecto, crear_tarea, redactar_whatsapp
  tools/general/  preguntar
scripts/asistente/registry.test.mjs   (node --test, sin red)
```

### Interfaz de una herramienta (`types.ts`)

- `name`: nombre en snake_case y en español, único. Es lo que ve el modelo.
- `group`: `buscar | crear | negocio | general`. Decide qué herramientas se ofrecen y qué modelo se usa.
- `description`: en español, una o dos oraciones sobre qué hace y cuándo se usa.
- `parameters`: esquema JSON con **solo propiedades string**. Los modelos abiertos fallan con null o con uniones, así que lo opcional se pide como «texto vacío si no lo dijo».
- `input`: esquema zod. El servidor valida con él lo que manda el modelo y otra vez lo que vuelve de la tarjeta.
- `auth`: `public | signed_in | professional | admin_pro`. `admin_pro` es la misma puerta de Pro (`PRO_ACCESS=admins`: rol admin y TOTP). Todo lo de `negocio` es `admin_pro`.
- `write`: si es `true`, `propose()` devuelve `{kind:'confirm', card}` **sin guardar**, y solo `apply()` guarda. La ruta llama a `applyConfirmed()` únicamente cuando la persona tocó «Confirmar». Ahí se vuelven a revisar el permiso y la entrada, y `apply()` usa los RPC existentes con `p_actor` = la cuenta.
- `status`: `planned` (esqueleto, no se ofrece al modelo) o `live`.
- `backedBy`: qué código existente se reutiliza.
- Lo que devuelve: `answer` (texto, enlace o resultados), `confirm` (tarjeta), `question` o `draft` (texto para copiar que no se guarda: WhatsApp, carta, reseña).

### Reglas para implementar en paralelo

1. Cada persona trabaja **en el archivo de su herramienta** (y en su test, `scripts/asistente/<herramienta>.test.mjs`). `registry.ts` ya importa todas las herramientas, así que no hay que tocarlo.
2. Para activar una herramienta se cambia `status:'planned'` por `'live'`. El test del registro exige `apply()` cuando `write:true`.
3. Los módulos del servidor (Supabase, búsqueda) se importan **dentro** de `propose`/`apply` con `await import(...)`, para que el registro siga siendo puro y los tests de node no necesiten red.
4. Sin datos privados en los registros: solo conteos, como hace hoy el asistente de Pro.
5. Crear una solicitud, configurar el perfil y publicar un empleo: el «Confirmar» puede ser el formulario existente abierto con los datos puestos (`answer` con `href`). Así no hace falta un `apply` nuevo.

### Enrutamiento (`router.ts`)

1. `classifyIntent()` decide por reglas, sin modelo (0 neuronas). `negocio` solo se elige si la cuenta pasa la puerta de Pro.
2. `buscar`: primero el camino determinístico que ya existe en `/api/ai-assistant` (catálogo y zonas). Si no entiende, el modelo rápido.
3. `crear` y `negocio`: el modelo con mejor puntaje en la evaluación.
4. Al modelo solo se le ofrecen las herramientas del grupo: el prompt es más corto y cuesta menos.
5. Variables: `ASISTENTE_MODELO_BUSCAR` y `ASISTENTE_MODELO_ACCION`.

## 3. Evaluación

(se completa con el resultado de la corrida del 2026-12-16)

## 4. Pendiente

- Ruta `/api/asistente` (proponer / confirmar) que use `routeAndExtract` + `proposeCall` + `applyConfirmed`, y que el concierge y `/asistente` la llamen.
- Arreglar el 404 de `/asistente` en la web (aceptar `platform:"web"` cuando `DIR_ENABLED`).
- Privacidad: hoy el asistente público **no** manda el texto de la persona a ningún modelo. Usar el modelo con texto libre en `buscar` y `crear` cambia eso, así que necesita el aviso de privacidad actualizado y el OK de Isaac antes de activarlo.
- Pasar las herramientas `crear_cliente`, `anotar_en_proyecto` y `crear_tarea` de `src/lib/pro/assistant/core.ts` al registro (reutilizando `buildProposal` y `applyActions`).
- Borrar los secretos `OPENAI_*` de los Workers (producción: OK de Isaac).
