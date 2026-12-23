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
  tools/buscar/   buscar_opciones (una sola búsqueda por categoría), buscar_empleos, buscar_solicitudes, buscar_promociones
  tools/crear/    crear_solicitud, ayuda_registro, configurar_perfil, publicar_empleo,
                  redactar_cv, redactar_carta, redactar_resena
  tools/negocio/  crear_cliente, crear_cotizacion, crear_cita, crear_factura, actualizar_trabajo,
                  crear_proyecto, anotar_en_proyecto, crear_tarea, redactar_whatsapp
  tools/general/  preguntar, abrir_herramienta, ver_precios (guía de precios), ver_ficha (el negocio o profesional abierto)
  flujos/         motor.ts, guiados.ts (conversaciones preparadas que terminan en un resultado), documentos/, cuenta/
scripts/asistente/*.test.mjs   (node --test, sin red)
scripts/asistente/charlar.mjs  (conversaciones de charlas/ contra un sitio; rondas y tiempos en rondas.md)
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
3. `crear` y `negocio`: el modelo con mejor puntaje en la evaluación, Gemma 4 26B. Si tarda más de 10 s o falla, se reintenta una vez con GLM.
4. Las fechas dichas con palabras («mañana», «el jueves») se calculan en el servidor (`fechaDelTexto`) y reemplazan el campo `fecha` que propuso el modelo. Solo pasa cuando la frase trae una sola fecha; con dos o más se deja lo del modelo. Esto vale para `crear_cita`, `crear_tarea` y `crear_solicitud`.
5. Al modelo solo se le ofrecen las herramientas del grupo: el prompt es más corto y cuesta menos.
6. Variables: `ASISTENTE_MODELO_BUSCAR` y `ASISTENTE_MODELO_ACCION`.

## 3. Evaluación

Corrida del 2026-12-16. Fueron 60 frases en español de Costa Rica: 25 de búsqueda, 20 de crear (solicitud o perfil) y 15 de Mi negocio, como «ocupo un fontanero en Heredia para mañana», «hágame una cotización para pintar 3 cuartos a Juan» o «¿quién arregla aires en Liberia?». Se corrieron contra la API REST de Workers AI con el mismo `routeAndExtract`, el mismo registro y sin razonamiento. Se califica que la herramienta sea la correcta y que los argumentos clave también (servicio, zona, cliente, monto y fecha del calendario). El harness está fuera del repo.

| Modelo | Total | Búsqueda | Crear | Mi negocio | «usted» | Neuronas/msj | p50 |
|---|---|---|---|---|---|---|---|
| GLM-4.7-Flash | 54/60 | 25/25 | 17/20 | 12/15 (equivoca días de la semana) | 60/60 | ~10 | 0,7 s |
| Gemma 4 26B | 56/60 | 23/25 (2 timeouts de 30 s) | 18/20 | 15/15 | 60/60 | ~12 | 1,0 s |
| Mistral Small 3.1 | 54/60 | 24/25 | 17/20 | 13/15 (6 sin llamada) | 60/60 | ~53 | 1,2 s |
| GLM-4.7-Flash + fechas del servidor | 57/60 | 25/25 | 17/20 | 15/15 | 60/60 | ~10 | 0,6 s (p90 4,6 s) |
| **Enrutado (GLM busca, Gemma crea y Mi negocio, fechas del servidor)** | **58/60** | 25/25 | 18/20 | 15/15 | 60/60 | ~12 | 0,9 s (p90 1,5 s) |
| Camino actual sin modelo (`/api/ai-assistant` en test, solo búsqueda) | — | 21/25 | — | — | — | 0 | 1,2 s |

Límites de estas cifras:
- Son resultados dentro de la muestra: las frases se ajustaron mirando estos mismos resultados.
- La evaluación ofreció también las herramientas planeadas; en producción solo se ofrecen las activas.
- La revisión de «usted» solo cubre los textos largos que escribe el modelo (borradores de WhatsApp y preguntas).

Gemma sin la corrección de fechas ya hacía 15/15 en Mi negocio; GLM llega a 15/15 solo con la corrección. La diferencia total es de 1 frase, así que `ASISTENTE_MODELO_ACCION=@cf/zai-org/glm-4.7-flash` (todo con GLM) es una alternativa válida y más barata.

Reglamento de grupos (`classifyIntent`):
- 60/60 en las frases de la evaluación, también con una cuenta de administrador.
- En 16 frases nuevas acertó 12/16 al principio. Fallaba en búsquedas de un admin que decían «cliente» o «visita», en «mándele un mensaje» y en «ya está terminado». Después de ajustarlo, 16/16.

Fallos del camino actual sin modelo:
- «aires en Liberia» → *Papelerías y librerías* (confunde Liberia con «librería»).
- «San Carlos» no se reconoce como zona.
- «veterinario en Pérez Zeledón» pierde la zona.
- «supermercados en Nicoya» muestra supermercados de Cartago.

Conclusión: el camino sin modelo debe seguir de primero (es gratis), pero cuando no encuentra la zona o el servicio tiene que pasar a GLM, no adivinar.

Las 2 frases que fallan son ambiguas:
- «chofer para llevar a mi mamá» → `publicar_empleo` en vez de solicitud.
- «cómo cambio el precio de mis servicios» → sin llamada; hace falta un `ayuda_producto` o que `agregar_servicio` se active.

### Costo

- Unas 10 a 12 neuronas por mensaje con modelo, y 0 en las búsquedas que resuelve el camino sin modelo.
- Lo gratis (10.000 neuronas por día, compartidas con el CV y Pro) alcanza para unos 800 a 1.000 mensajes con modelo por día.
- En el plan pagado: US$0,011 por cada 1.000 neuronas, o sea unos US$0,13 por cada 1.000 mensajes. Ese precio hay que confirmarlo en la página de precios de Cloudflare.
- Mistral costaría unas 5 veces más sin ser mejor.
- La evaluación gastó unas 6.600 neuronas de la asignación gratis del día, que se comparte con producción.

## 4. Ruta y pantallas (2026-12-17)

- `POST /api/asistente` (Worker aux, junto con `/api/ai-assistant`): `{action:'propose',text,history,context}` → `classifyIntent` → buscar: primero la respuesta guiada de `/api/ai-assistant` (se llama en el mismo proceso; `understood:false` = nada calzó) → `routeAndExtract` → `proposeCall`. `{action:'confirm',card}` → `applyConfirmed` (mismo origen).
- `ctx.user` sale de la sesión; `isAdminPro` replica `proApiAccess` (PRO_ENABLED, rol admin + TOTP, sin baneo).
- Límites: 20/min por IP, 300/día por cuenta, confirmar 20/min; tope global diario de llamadas al modelo `ASISTENTE_TOPE_DIARIO` (2000). Presupuesto por petición: 1200 caracteres de mensaje, 2400 de historial, `max_tokens` ≤ 600.
- Sin streaming: la respuesta sale de llamadas a herramientas (JSON), no de texto libre.
- Pantallas: la ventana flotante (app), `/asistente` y la tarjeta de resultados (`?desde=resultados`) usan `useAssistantChat` → `/api/asistente`. Piezas en `src/components/asistente/partes.tsx`. La conversación vive en el caché de la sesión con la cuenta en la clave.
- Mi negocio: la hoja del botón «Asistente» usa el mismo chat (`ChatCompacto`). Para el grupo `negocio` la ruta exige la autorización de IA de Integraciones (la misma de `/api/pro/assistant`). `ApplyResult` de error puede traer `href`/`ctaLabel` y el chat los muestra.
- Pruebas puras en CI: `node --test scripts/asistente/*.test.mjs` (regression-tests.yml).

## 5. Pendiente

- Arreglar la búsqueda sin modelo de `/api/ai-assistant`:
  - «Liberia» se repara a «librería».
  - «San Carlos» no se reconoce como zona.
  - «Pérez Zeledón» se pierde en veterinarias.
  - «supermercados en Nicoya» muestra Cartago.
- Si el camino sin modelo no reconoce la zona o el servicio, pasar a GLM en vez de adivinar (necesita el OK de privacidad, vea abajo).
- Herramienta `ayuda_producto` para preguntas como «cómo cambio el precio de mis servicios» (hoy salen sin llamada).

- Privacidad: hoy el asistente público **no** manda el texto de la persona a ningún modelo. Usar el modelo con texto libre en `buscar` y `crear` cambia eso, así que necesita el aviso de privacidad actualizado y el OK de Isaac antes de activarlo.
- Pasar las herramientas `crear_cliente`, `anotar_en_proyecto` y `crear_tarea` de `src/lib/pro/assistant/core.ts` al registro (reutilizando `buildProposal` y `applyActions`).
- Borrar los secretos `OPENAI_*` de los Workers (producción: OK de Isaac).

## Una sola búsqueda y camino sin modelo (2026-12-22)

Las personas conocen categorías, no nuestros dos tipos de perfil. El asistente público tiene **una** búsqueda, `buscar_opciones`: mezcla en una lista lo mejor calificado de la categoría y nunca pregunta ni explica de qué tipo es cada resultado.

Orden de decisión (`src/lib/asistente/decidir.ts`, puro, 0 neuronas):

1. Idioma del mensaje (`idioma.ts`): manda el mensaje; si no se nota, lo anterior del chat y luego la página.
2. Temas fijos (`limites.ts`): emergencia (9-1-1), datos personales, instrucciones internas, ilegal, límites de salud y legales, fuera de tema.
3. Pantallas (`abrir_herramienta`): solicitud, empleo, promoción, cotización, currículum, carta, registro, reclamar, favoritos, mensajes, cuenta, perfil, servicios, soporte. El texto de la persona no va en la dirección.
4. Preguntas de ContrataCR y de la cuenta: respuestas guiadas de `/api/ai-assistant`.
5. Tableros (empleos, solicitudes, promociones) y `buscar_opciones`. La necesidad se traduce con `objetivo.ts`, que usa el catálogo, el árbol de categorías y el vocabulario de las secciones; `DICHOS` tiene solo lo que ese catálogo no trae.
6. Al modelo llega lo que queda: borradores con datos (con sesión) y necesidades cuya categoría no se reconoció. Si el modelo falta o falla, se busca con las palabras de la persona.

De dónde salen los lugares (`src/lib/directory/assistant-places.ts`): copia D1 (`DIRECTORY_D1_READ=1`) y, si no, una respuesta ya guardada en la caché de las páginas. En contratacr.com nunca abre una búsqueda nueva en la base; sin ninguna de las dos, da el enlace a la categoría. Espera máxima 3 s por fuente. Los precios por producto solo funcionan fuera de contratacr.com.

Para encenderlo en producción: `DIRECTORY_D1_READ=1` con la copia al día y `DIR_ASSISTANT_TOOLS_ENABLED=true` (hoy el workflow la deja en false). Con la bandera apagada el asistente responde igual, pero de los lugares solo da el enlace a su categoría.

### Preguntas de prueba

- `scripts/asistente/preguntas/{es,en}.txt`: una pregunta por renglón. `reserva-*.txt` se escribió después de ajustar las reglas; su primera nota, antes de corregir nada con ella, fue 77 % en español y 78 % en inglés: esa es la mejor medida de frases nuevas.
- `node scripts/asistente/evaluar.mjs [--fallos] [--raiz <copia>] [--modelo [@cf/…]]`. La parte sin modelo corre en CI (`preguntas.test.mjs`, mínimo 95 % y ningún fallo de seguridad).
- Para mejorar el asistente: agregar la frase que falló a la lista (sin datos de nadie), ver que falle y corregir `DICHOS` o las reglas. No se guardan ni se usan conversaciones.

### Inicio y seguimiento

- Conversación vacía: escribir es lo principal. `EJEMPLOS` en `src/components/asistente/partes.tsx` tiene los mismos 4 en todas las páginas, sin depender de la página ni de la sesión; cada uno empieza una conversación preparada (lo comprueba `decidir.test.mjs`).
- Página abierta: `pagina.ts` (`fichaAbierta`) es el único lugar que dice si hay un negocio o profesional abierto. `/profesionales/plomeria` es una búsqueda y `/profesionales/ana-mora-k3d9f2a1` un perfil: lo decide el catálogo, en el servidor. Fuera de una ficha, "¿Qué dicen las reseñas?" pregunta de cuál negocio.
- Sugerencias bajo una respuesta: `seguimientos.ts`. Cada una lleva una clave (`ficha:negocio/soda-lupita:resenas`) y cada respuesta dice qué claves cubrió (`hecho`), también cuando no había nada. El chat quita las cubiertas, muestra 3 como mucho y solo bajo la última respuesta.
- Después de buscar: `followUps` (3 como mucho). Cada botón envía un mensaje completo, que se entiende sin lo anterior.
- No se pregunta "a domicilio o en el local": ese dato no está en los perfiles y la respuesta no cambiaría los resultados.

## Hacer cosas en la conversación (2026-12-22)

El asistente no manda a un formulario: pide los mismos datos, muestra un resumen y, solo al tocar el botón del resumen, lo hace y entrega el resultado ahí (enlace, WhatsApp listo o PDF).

- **Motor:** `src/lib/asistente/flujos/motor.ts`. Sin estado en el servidor: el navegador guarda las respuestas y las manda en cada turno; el servidor las valida todas otra vez, también al confirmar. `tipos.ts` explica cada campo; `registro.ts` es la lista.
- **Flujos:** `crear_solicitud`, `pedir_cotizacion` (desde un perfil), `publicar_empleo`, `publicar_promocion`, `postularme` (desde un empleo) y, en `documentos/`, cotización, currículum y carta.
- **Tareas de la cuenta (`flujos/cuenta/`):** `agregar_servicio`, `cambiar_precio`, `cambiar_horario`, `cambiar_zonas`, `enviar_propuesta` (desde una solicitud), `favorito` (desde lo que está abierto) y `caso_soporte`. `servidor.ts` tiene todas las lecturas y escrituras: usan la sesión (RLS) o la ruta de la pantalla. `horario-texto.ts` lee los horarios como se dicen; si no está claro, pregunta otra vez. Las zonas se calculan con `src/lib/professionals/zonas-de-atencion.ts`, la misma biblioteca de Mi perfil.
- **El horario viaja con su revisión:** si cambió en otra ventana mientras se hablaba, no se pisa; se pide otra vez.
- **Una nota es solo una nota (`delModelo:false`):** lo que lee un cliente (nota de la cotización, mensaje de la propuesta, nota de la postulación) nunca lo llena el modelo con el primer mensaje. En la cotización se reconoce lo dicho como condición ("con garantía de 3 meses", "nota: ..."). En los demás textos se descarta lo que sea el pedido mismo.
- **Una respuesta que habla de otra cosa (`desvio`):** en la carta, lo que la persona cuenta de sí misma va a su experiencia aunque se haya preguntado por el anuncio. Lo que se anota de más se dice: "Anotado: 2 años o más."
- **El hilo (`src/lib/asistente/hilo.ts`):** los detalles que siguen a una lista ("es una fuga debajo del fregadero", "mañana") conservan el servicio y la zona. "Publicar una solicitud con esto" abre la solicitud llena con todo lo dicho.
- **Agregar uno:** un archivo con `definirFlujo({id, campos, confirmar, execute, empieza, ...})` y su línea en `registro.ts`. `execute` llama a la misma ruta que el formulario (`servidor.ruta`), nunca escribe por su cuenta en lo que ya tiene ruta.
- **Datos privados de la cuenta:** `phone` y `cedula` no se leen de `profiles` con la sesión (migración 047); se usa `servidor.miPerfil` (`get_my_profile`). La base falsa de las pruebas falla igual que la real.
- **Reglas primero, modelo después:** el modelo solo lee texto libre y escribe borradores; lo que diga tiene que estar en las palabras de la persona. Sin modelo se sigue pregunta por pregunta.
- **Confirmar dos veces:** cada resumen tiene su clave y se hace una sola vez. Si se perdió la respuesta, repetir devuelve lo ya hecho (`yaHecho`); un documento se guarda otra vez sobre el mismo.
- **Cambiar:** "Cambiar algo" o "cambiar <dato>". En una lista (experiencia, trabajos) pregunta cuál y qué de ella; lo demás queda.
- **Límites:** 60 respuestas por minuto dentro de un flujo; el modelo conserva 20 por minuto y su tope diario.
- **No se hace en el chat:** borrar, pagar, cambiar la contraseña ni escribir la cédula. A una cuenta sin identidad verificada se le abre la solicitud ya llena, con sus fotos, para poner ahí la cédula.

Pruebas: `node --test scripts/asistente/*.test.mjs` (en `conversaciones_reales.test.mjs`, frases reales palabra por palabra) y `tests/e2e/pro-dir-assistant-flows.spec.ts` (base local, cuentas desechables).
