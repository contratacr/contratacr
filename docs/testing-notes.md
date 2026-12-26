# Notas para el testing manual (directorio estilo Yelp + Pro estilo Houzz)

Lista viva de QA manual de todo lo que NO está en producción todavía. Solo se ve con las banderas del directorio y de Pro encendidas (`DIR_ENABLED`, `PRO_UI_ENABLED`, `PHONE_DIRECTORY_HEADER`, etc.). Regla del dueño: "Todo lo que vamos agregando o quitando hay que ir haciendo notas para el testing de más adelante."

Fuente: `git log --since=2026-11-19` en `~/dl/pro-run` (556 commits). Última revisión de esta lista: 2026-11-27, hasta el commit `9b770fcea`.


## Asistente: lo que la persona ya tiene aquí (2026-12-25, ronda 43, `docs/asistente/rondas.md`)

- [ ] "Pedí ayuda y nadie contesta", "fue ayer", "la quiero cerrar": abre Mis solicitudes, dice qué hacer y cómo cerrarla.
- [ ] "La clave no me sirve": sin sesión abre recuperar contraseña; con sesión, Cuenta y seguridad. "Ya puse el correo y no llega nada" habla del correo no deseado y ofrece soporte.
- [ ] Después de Cotizaciones, currículum o carta: "¿y cómo la mando?", "¿y cómo lo descargo?", "¿dónde queda?". Contesta de ese documento.
- [ ] "Un pintor se llevó el adelanto": reclamo, reportar y soporte, sin ofrecer pintores. "Se llevó el depósito, ocupo otro pintor en Heredia" sí muestra pintores.
- [ ] Con una lista a la vista, "sí" pregunta de cuál; "how do I pay him?" dice que se paga directamente.
- [ ] "Catering en Cartago" y "también ocupo sillas": alquiler de mobiliario. "Sillas para tapizar": tapicería.

## Asistente: qué se conserva del turno anterior (2026-12-25, ronda 42, `docs/asistente/rondas.md`)

- [ ] "Ocupo un electricista en Limón", "y un plomero", "volviendo al electricista, en Siquirres": plomeros en Limón y luego electricistas en Siquirres.
- [ ] "Restaurantes en Jacó" y "que sea de comida china": comida china en Jacó. "Plumber in Jaco" y "what about the whole province": Puntarenas.
- [ ] "Ocupo un pintor en Heredia" y "quiero contratarlo fijo para mi empresa": abre el formulario de empleo vacío. "La mía no sale, tengo una ferretería ahí": ofrece registrar el negocio.
- [ ] Después de una búsqueda, "más IVA", "mi cel es…" o "uno que tenga piscina" no muestran contadores, celulares ni limpieza de piscinas.
- [ ] "Quiero poner una queja de un negocio" explica cómo reportarlo; "no, eso es todo" se despide.
- [ ] "Yoga classes in Dominical", "not that", "a surf instructor": dice que no encontró en Dominical y ofrece publicar una solicitud.

## Asistente: conversaciones de varios turnos (2026-12-25, ronda 41, `docs/asistente/rondas.md`)

- [ ] "Ocupo un plomero en Heredia" y después "no, digo un pintor", "perdón, no era Heredia, era Alajuela" o "eso no era": cambia el servicio, cambia el lugar, o pide que lo diga con otras palabras.
- [ ] "Soy pintor" abre el registro con los botones "Ver solicitudes de pintura" y "Buscar pintura", y los dos funcionan. "Soy pintor y ocupo un electricista" muestra electricistas.
- [ ] "Tengo una soda en Cartago" ofrece registrar el negocio; "quiero un currículum" y luego "no, una carta" abre la carta vacía.
- [ ] "No me carga la página" ofrece soporte; "ocupo que me hagan una página web", no.
- [ ] El buscador de lugares y el de servicios sugieren lo mismo que antes (ahora leen el catálogo una sola vez).
