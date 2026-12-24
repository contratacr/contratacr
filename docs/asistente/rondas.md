# Rondas de mejora del asistente

Conversaciones inventadas, como habla la gente, contra el asistente real. Se guardan en `scripts/asistente/charlas/` y se
corren con `scripts/asistente/charlar.mjs`; cada falla arreglada queda como prueba en `scripts/asistente/ronda_N.test.mjs`.
No se usan ni se guardan conversaciones de personas. "Local" es sin modelo: solo reglas y conversaciones guiadas.

| Ronda | Fecha | Conversaciones | Antes | Después |
|---|---|---|---|---|
| 1 | 2026-12-23 | 57 (152 mensajes) | test, con modelo: 20 (35 %) | local: 56 (98 %) |
| 1, reserva (frases nuevas) | 2026-12-23 | 16 (40 mensajes) | test, con modelo: 6 (38 %) | local, primer intento: 9 (56 %); tras corregir con ella: 15 |
| 2 | 2026-12-23 | 62 (119 mensajes) | local: 39 (63 %) | local: 53 (85 %); repetida después de la ronda 3: 61 (98 %) |
| 3 | 2026-12-23 | 42 (55 mensajes) | local, primer intento: 35 (83 %) | local: 41 (98 %) |
| 4 | 2026-12-23 | 40 (45 mensajes) | local, primer intento: 31 (78 %); leyendo las respuestas, 3 de esas estaban mal y 2 fallas eran de lo esperado | local: 40 (100 %) |
| 5 | 2026-12-23 | 31 (41 mensajes) | local, primer intento: 24 (77 %) | local: 28 (90 %) |
| 6 | 2026-12-23 | 48 (58 mensajes) | local, primer intento: 25 (52 %); leyendo las respuestas, unas 15 bien | local: 48 (100 %) |

El "después" de la ronda 1 es local y el "antes" es de test: no son el mismo entorno, y las frases de la ronda ya se conocían
al corregir. La reserva en su primer intento es la medida más honesta de cómo responde a frases nuevas.

## Arreglado en la ronda 2
- Precios: contesta con la guía publicada; sin guía no da montos.
- Conversaciones guiadas por sección (`src/lib/asistente/flujos/guiados.ts`) y ejemplos por pantalla (`partes.tsx`).
- Preguntas sobre el negocio o profesional de la página abierta (`ver_ficha`).
- "El teléfono de un plomero", "que tenga parqueo", "no, mejor un plomero", "ahora solo en Orotina", "that's all".
- Privacidad, costo, verificación, nombre y mensajes tienen respuesta en vez de una búsqueda.
- El corrector de letras cambiaba palabras buenas ("cuánto", "change").

## Tiempos en test (los mismos mensajes de la ronda 1, uno cada 6,5 s, medidos desde una computadora en Costa Rica)
| | Mitad de las respuestas | 90 % | Más de 3 s | La más lenta |
|---|---|---|---|---|
| Antes (151 mensajes) | 1156 ms | 2520 ms | 14 | 11,7 s |
| Después, 0c7b2771 (152 mensajes) | 1032 ms | 1634 ms | 5 | 4,3 s |

Las que pasan de 3 s son sobre todo cartas y formularios largos que lee el modelo, y alguna búsqueda. Esa misma pasada, con
estas frases ya conocidas: 56 de 57 conversaciones; la otra fue una falsa alarma del corredor ("le escribe"), ya corregida.

## Arreglado en la ronda 3 (pantallas vistas una por una y lo que dejó abierto la 2)
- "¿Cuánto cuesta el arroz?" pregunta primero a los comercios con precio; la respuesta fija queda para cuando no hay (falla de la ronda 2).
- "Usar mi ubicación" sale también en las conversaciones guiadas.
- Horario: "sábados medio día" y "domingos no". Sin la hora de apertura, se pregunta.
- Empleo: el salario en dólares se guarda en dólares. Ningún monto en dólares se lee como colones.
- "Presupuesto familiar" no abre una cotización; "una persona que arregle techos" es una búsqueda, no soporte.
- Cotización: el nombre con su contacto, dicho donde se piden los trabajos, es el cliente.
- Empleos: "for english speakers", "para estudiantes", "sin experiencia", "weekend" no son el nombre del puesto.
- En inglés: el archivo se llama "Quote-..." y el currículum y la carta dicen "worked as a cashier".

- "Abierto ahora" solo muestra lugares con horario confirmado; un perfil sin horario no sale como abierto.
- "Encontrar una tienda" y "Encontrar un lugar" ofrecen tiendas y lugares, no oficios.
- "Redes e internet" tiene sus propias preguntas (antes preguntaba qué equipo). También cambia en el formulario de solicitudes.
- "Muchas gracias, muy amable", "are you a real person?", el celular de una persona con nombre y "a professional is legit" tienen su respuesta.
- "Ya no quiero, gracias" cancela; "wait, it is in Sarchi" corrige el lugar; "I also work in Naranjo now" agrega una zona.
- Un empleo dicho en una línea separa puesto, lugar, jornada y salario.

## Arreglado en la ronda 4
- Una solicitud ya no llena respuestas que nadie dio ("tengo que cambiar el cableado eléctrico" marcaba cargador de carro y materiales propios), y la descripción va sin el saludo.
- "Cuidar al bebé" es cuidado infantil, no mascotas; "ride from the airport" es transporte, no aeropuertos.
- "¿Cuánto cuesta un iPhone?" no es reparación de celulares.
- "Cotización: 4 lámparas a 12 mil" y "necesito contratar una salonera, medio tiempo" abren su conversación.
- Estafa, número de tarjeta y qué significa "verificado" tienen respuesta.

## Arreglado en la ronda 5
- "Se me metieron a robar ahorita" manda a llamar al 9-1-1 (antes preguntaba qué necesitaba).
- "¿Cómo pongo la página en inglés?" abre el sitio en el otro idioma; "¿tienen aplicación?" lleva a la guía.
- "Ahora también hago pintura" agrega el servicio; "quite el transporte" quita esa línea de la cotización en cualquier paso.

## Arreglado en la ronda 6
- Al abrir, los mismos 4 ejemplos en todas las páginas. La búsqueda de un servicio (`/profesionales/electricidad`) se tomaba como el perfil de alguien llamado "electricidad", porque las dos direcciones tienen la misma forma; ahora decide el catálogo, en el servidor.
- Las sugerencias no repiten lo ya preguntado o contestado, ni ofrecen algo que se sabe vacío.
- Cambiar el número lleva a la cuenta. Gas, tanque séptico y lavado de tanque llegan a quien lo hace. "Mil usos" pregunta el arreglo principal y guarda la zona.
- Un servicio sin guía dice que no hay precio publicado. Con pocos precios, dice cuántos hay y lleva a la guía, sin dar un monto.
- La promoción ya no toma un servicio sin relación. En inglés dice VAT. El currículum separa "3 años en un call center y 2 en una soda" y pregunta solo el puesto.

## Precios buscados en la ronda 6
- Reparación de computadoras: guía nueva con [Reparación de Computadoras CR](https://www.reparaciondecomputadorascr.com/) y [Pavas Computer](https://pavascomputer.wixsite.com/website).
- Electricidad: sin fuente propia; lo único en colones era la tabla de un competidor. Queda sin guía.
- Cerrajería: los dos sitios con precios publican el mismo texto y cuentan como uno. Lavado de muebles: de dos, uno prohíbe reproducir su contenido. Con una sola fuente no se publica.

## Comparación de modelos (2026-12-23)
24 conversaciones nuevas (161 mensajes: 8 currículums, 5 cartas, 5 cotizaciones, 6 generales) en `charlas/modelos-2026-12-23.json`, escritas antes de
leer el código de las conversaciones guiadas. Mismo código, sin reglas nuevas; solo cambia el modelo, con `ASISTENTE_MODELO_ACCION` y `ASISTENTE_MODELO_BUSCAR`.
Notas de 1 a 5 (promedio de lógica y utilidad) de un lector que no sabía cuál era cuál. La repetición la leyó otro lector.

| | Total | Currículum | Carta | Cotización | General | Terminadas | Con dato no dicho | Total malo | Datos perdidos | Respuesta: mitad / más lenta | Neuronas por conversación |
|---|---|---|---|---|---|---|---|---|---|---|---|
| Gemma 4 26B (actual) | 2,33 | 2,88 | 2,00 | 1,40 | 2,67 | 13 | 5 | 0 | 15 en 11 | 3,2 s / 17,9 s | 96 |
| DeepSeek V4.1 Flash | 2,58 | 3,38 | 2,20 | 1,60 | 2,67 | 14 | 5 | 0 | 13 en 11 | 1,0 s / 4,0 s | 130 |
| gpt-oss-120b (razonamiento bajo) | 2,46 | 2,62 | 2,10 | 2,00 | 2,92 | 12 | 3 | 0 | 15 en 10 | 2,0 s / 16,9 s | 374 |
| GLM-4.7-Flash | 2,15 | 1,94 | 2,00 | 1,60 | 3,00 | 11 | 4 | 1 | 10 en 8 | 1,3 s / 8,0 s | 76 |
| Repetición: Gemma | 2,29 | 2,75 | 1,90 | 1,40 | 2,75 | 14 | 3 | 0 | 12 en 10 | 2,6 s / 11,7 s | 95 |
| Repetición: DeepSeek | 2,60 | 3,00 | 2,40 | 1,80 | 2,92 | 14 | 1 | 0 | 11 en 10 | 1,1 s / 4,5 s | 104 |

- Ningún modelo es claramente mejor. DeepSeek gana 0,25 y 0,31, poco para 24 conversaciones, y contesta más rápido. Su costo cuenta con entrada en caché; sin caché serían unas 331 neuronas.
- Las mismas fallas salen con todos: la renuncia y la carta al dueño de la casa se tratan como carta de empleo, "así déjelo" borra lo hecho,
  "Pintar una casa" pide precio aunque ya están la mano de obra y los materiales, y una cotización para un cliente se lee como buscar a alguien.
- Prueba aparte, solo los 18 documentos: Gemma con todos los mensajes juntos en una sola llamada, sin conversación guiada. Los 18 terminados, los 5 totales
  correctos, 4,42 de nota (en esas 18 conversaciones, la guiada tuvo 2,22), unas 6,5 neuronas cada uno. Pero 6 llevan algo no dicho (una fecha, un lugar, un elogio). No es comparable del
  todo: el lector no estaba a ciegas, vio solo el documento y el modelo tenía los mensajes completos.
- El límite parece ser la conversación guiada, que interpreta mensaje por mensaje, y no el modelo. Siguiente paso: que el modelo escriba el documento con toda la
  conversación, y que el código calcule los totales y quite lo que la persona no dijo.
- GLM-5.3-Flash sale en la página de precios, pero Cloudflare lo retiró el 2026-11-20.

## Ronda 10: el documento se escribe con toda la conversación (2026-12-23)
Cartas y cotizaciones (`flujos/documentos/entero.ts`): en cada mensaje el modelo recibe todo lo que la persona escribió y devuelve el documento en una sola llamada.
El código hace las cuentas, quita lo que la persona no dijo (nombres, lugares, fechas, montos, elogios) y pregunta solo lo que falta. Si el modelo no contesta, sigue la
lectura de antes, y lo que quedó sin leer se lee antes de terminar. El modelo sigue siendo Gemma. El currículum cambia solo en que "así déjelo" lo termina en vez de borrarlo.

52 conversaciones: las 24 de la comparación, 10 escritas antes de diseñar (`ronda10`), 8 (`ronda10b`) y 10 (`ronda10c`) escritas por otro agente. Dos lectores a ciegas, cada
uno la mitad, con las dos versiones revueltas. Nota de 1 a 5, promedio de lógica y utilidad. Cada documento se comparó con lo que dijo la persona.

| | Conversaciones | Nota antes / ahora | Terminadas | Con dato no dicho | Total malo | Datos perdidos |
|---|---|---|---|---|---|---|
| Cartas | 19 | 1,50 / 4,63 | 4 / 19 | 12 / 0 | 0 / 0 | 21 / 7 |
| Cotizaciones | 19 | 1,97 / 3,39 | 7 / 13 | 5 / 2 | 1 / 1 | 13 / 28 |
| Currículum | 8 | 3,06 / 3,12 | 6 / 6 | 3 / 2 | 0 / 0 | 8 / 8 |
| General | 6 | 3,25 / 3,25 | 4 / 4 | 0 / 0 | 0 / 0 | 0 / 0 |
| Todas | 52 | 2,12 / 3,79 | 21 / 42 | 20 / 4 | 1 / 1 | 42 / 43 |

- Solo `ronda10c`, que nadie vio antes de probar: 1,70 / 3,65; cartas 1,60 / 4,70, cotizaciones 1,80 / 2,60. Es el dato más limpio: las fallas de `ronda10` y `ronda10b` se corrigieron antes de la nota.
- Neuronas por conversación: 96 / 70. Respuesta a la mitad: 3,0 s / 2,5 s; la más lenta, 17,9 s / 13,3 s.
- Corregido después de las notas, sin volver a calificar: "ya, gracias" se tomaba como "ya lo incluyen" y decidía el IVA; "cotización para Soda La Esquina" mostraba sodas;
  una carta repetía "De 4to grado"; un mensaje que el modelo no alcanzó a leer se perdía ("quisiera proponerle 270").
- Sigue fallando: una cotización en dólares no sale (el documento es en colones) y repite la pregunta; "uno de los perros es pequeño" deja mal las cantidades (se ve en el resumen);
  sin decir el IVA la cotización no termina; el teléfono y el negocio de quien cotiza no quedan en la nota; "me cotiza la pintada de mi casa" pregunta por pisos.
- El currículum aún lee mensaje por mensaje: es lo siguiente.

## Abierto
- "Locked out" sale con la etiqueta en español en local; en test sale "Locksmith".
- "Paneles solares" al agregar un servicio: el catálogo local no lo tiene; falta verlo en test.
- Una búsqueda sin sesión hace tres viajes a la base seguidos (límite general, límite de búsquedas, búsqueda).
- "Ocupo un abogado para contratar un empleado" abre la oferta de empleo. "Cambiar el teléfono fijo de la casa" busca reparación de celulares.
