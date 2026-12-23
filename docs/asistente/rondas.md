# Rondas de mejora del asistente

Conversaciones inventadas, como habla la gente, contra el asistente real. Se guardan en `scripts/asistente/charlas/` y se
corren con `scripts/asistente/charlar.mjs`; cada falla arreglada queda como prueba en `scripts/asistente/ronda_N.test.mjs`.
No se usan ni se guardan conversaciones de personas. "Local" es sin modelo: solo reglas y conversaciones guiadas.

| Ronda | Fecha | Conversaciones | Antes | Después |
|---|---|---|---|---|
| 1 | 2026-12-23 | 57 (152 mensajes) | test, con modelo: 20 (35 %) | local: 56 (98 %) |
| 1, reserva (frases nuevas) | 2026-12-23 | 16 (40 mensajes) | test, con modelo: 6 (38 %) | local, primer intento: 9 (56 %); tras corregir con ella: 15 |
| 2 | 2026-12-23 | 62 (119 mensajes) | local: 39 (63 %) | local: 53 (85 %); lo que faltaba se corrigió después y no se ha vuelto a correr completo |

El "después" de la ronda 1 es local y el "antes" es de test: no son el mismo entorno, y las frases de la ronda ya se conocían
al corregir. La reserva en su primer intento es la medida más honesta de cómo responde a frases nuevas.

## Arreglado en la ronda 2
- Precios: contesta con la guía publicada; sin guía no da montos.
- Conversaciones guiadas por sección (`src/lib/asistente/flujos/guiados.ts`) y ejemplos por pantalla (`partes.tsx`).
- Preguntas sobre el negocio o profesional de la página abierta (`ver_ficha`).
- "El teléfono de un plomero", "que tenga parqueo", "no, mejor un plomero", "ahora solo en Orotina", "that's all".
- Privacidad, costo, verificación, nombre y mensajes tienen respuesta en vez de una búsqueda.
- El corrector de letras cambiaba palabras buenas ("cuánto", "change").

## Abierto
- Horario con "sábados medio día" pierde el resto y vuelve a preguntar.
- Salario en dólares de un empleo no se toma.
- Promoción: toma el único servicio del profesional aunque no tenga relación.
- "Quiero hacer un presupuesto familiar" abre una cotización.
- Cotización: un nombre con correo escrito donde se piden trabajos se toma como un trabajo.
- "Paneles solares" al agregar un servicio: el catálogo local no lo tiene; falta verlo en test.
