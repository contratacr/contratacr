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

## Abierto
- "Locked out" sale con la etiqueta en español en local; en test sale "Locksmith".
- "Paneles solares" al agregar un servicio: el catálogo local no lo tiene; falta verlo en test.
- Una búsqueda sin sesión hace tres viajes a la base seguidos (límite general, límite de búsquedas, búsqueda).
- "Ocupo un abogado para contratar un empleado" abre la oferta de empleo. "Cambiar el teléfono fijo de la casa" busca reparación de celulares.
