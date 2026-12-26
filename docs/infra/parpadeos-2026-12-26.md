# Parpadeos al cambiar de pantalla (2026-12-26)

Qué se midió, qué se corrigió y qué queda. Cuadro por cuadro con `tests/e2e/parpadeo-navegacion.ts`, teléfono de 390x844 en
modo app, webkit-mobile y chromium-mobile de Playwright. "Antes" es el sitio de pruebas sin estos cambios; "después", una
compilación de producción local de esta rama con los datos de prueba.

Cuentas: visitante, `e2e.pro` (vista de trabajo) y `e2e.client` (vista de cliente). Las dos tienen perfil profesional: **una
cuenta que solo es de cliente no se midió**.

## Corregido

| Recorrido | Qué se veía | Causa | Comprobado |
| --- | --- | --- | --- |
| En la app, enlace a una parte de otra página (`#…`): trabajo popular → su guía de precios | Abría en el trabajo y saltaba arriba; se quedaba arriba | `mobile-app-bridge` lleva cada sección a su comienzo sin mirar el `#` | Antes falla 8 de 8; después pasa 8 de 8 (los dos navegadores). `sin-parpadeo-navegacion` |
| Mi panel → Estadísticas, primera entrada | Dos esqueletos distintos | Uno genérico al bajar el código y otro al pedir los datos | Antes falla 4 de 4; después pasa 4 de 4 (dos cuentas, dos navegadores). `sin-parpadeo-navegacion` |
| Publicar solicitud, empleo o promoción, primera entrada | En blanco 182 a 213 ms | El esqueleto esperaba 180 ms con la pantalla ya cambiada | Antes, en blanco; después, sin blanco. `sin-parpadeo-navegacion` (la línea del empleo pide la base sembrada: sin correr) |
| Mis solicitudes con `?project=`: abrir y volver | Al volver, la lista se deslizaba otra vez a la tarjeta; al abrir, a veces no llegaba a ella | Se repetía el deslizamiento; y una actualización de la lista lo cancelaba | Antes falla en los dos; después pasa. `volver-a-la-tarjeta-abierta` |
| Publicar una solicitud desde su página → verla → atrás | El formulario otra vez, vacío | La solicitud se abría encima del formulario | Antes falla en los dos; después pasa. `atras-despues-de-publicar` (la respuesta de publicar es simulada) |
| Ventanas que abren otra página: guías del panel, "no logré contactar", seguimiento de reseña, avisos, guardar en lista, solicitud publicada | El iPhone enseña la ventana al deslizar hacia atrás | Se navegaba con la ventana puesta o con su entrada en el historial | El mecanismo, en el simulador (abajo), y el orden, en `tests/direct-chat/cerrar-y-abrir.test.mjs`. **Cada ventana en la app, no** |
| Volver a los postulantes de un empleo | La lista iba otra vez al postulante resaltado | Se repetía el deslizamiento | **Solo leído en el código**, sin prueba |

## El gesto del iPhone, en el simulador

iPhone 17, iOS 26.5, una página de laboratorio en un WebView como el de la app (no la app ni ContrataCR). El gesto lo
dispara una función de prueba de WebKit, no un dedo. Video leído cuadro por cuadro:

| Al abrir la otra página, la ventana… | Durante el gesto se ve |
| --- | --- |
| sigue abierta | la ventana, unos 0,4 s |
| se quita en el mismo toque | la ventana, unos 0,5 s |
| sigue abierta y su entrada queda en el historial | la ventana, unos 0,4 s |
| se quita y se esperan 60 ms | la lista, nunca la ventana |
| se quita, sale su entrada y se esperan 60 ms (`cerrarYAbrir`) | la lista, nunca la ventana |

## Medido y sin parpadeo, ida y vuelta (historial y flecha)

- Visitante: portada ↔ servicios; listas ↔ detalle de empleos, promociones y solicitudes; resultados ↔ perfil;
  restaurantes ↔ negocio; fotos de un negocio (abrir y cerrar, misma altura).
- Las dos cuentas: Mi panel ↔ Mi perfil, Servicios, Fotos, Solicitudes, Guardados, Herramientas y Empleos; Herramientas ↔ CV;
  avisos ↔ conversación.
- Solo `e2e.pro`: Promociones, Soporte, carta y cotización, solicitud recibida ↔ detalle, guardado ↔ ficha, barra de abajo
  Mi panel ↔ Mensajes.

## Avisos de la sonda que no son parpadeo

- "Cotizar, Llamar" se va y vuelve al abrir un perfil: durante el fundido la sonda da por tapado lo de los últimos 60 px.
- La lista "perdía" su altura: era el clic de Playwright, que desplaza antes de tocar.

## Pendiente

- **Decidir: menú lateral, buscador a pantalla completa y ventana de crear.** Siguen abiertos hasta que la página nueva está
  lista, a propósito (si no, se veía la pantalla de abajo; lo asegura `create-sheet-navigation`). Por lo visto en el
  simulador, el iPhone los enseñará al deslizar atrás. No se cambiaron.
- Estadísticas entrando con `?mode=use` en la cuenta de cliente: en WebKit aún salen dos formas de esqueleto. Sin resolver.
- Volver al mapa de restaurantes: los números de los grupos de negocios se van y vuelven un momento. Sin investigar.
- Volver tras una acción que llama a `router.refresh()` (postularse): Next vacía su memoria y puede salir el esqueleto. Leído.
- Vistos una sola vez y sin investigar: volver de Empleos a Mi panel recargó el documento (WebKit, local); "Presencial" se fue
  y volvió al abrir publicar empleo (Chromium, local).
- Sin medir: Mis solicitudes con datos reales ↔ detalle, editar una publicación, conversación → perfil, vista previa del CV,
  asistente ↔ resultado, enviar propuesta o cotización → Mensajes, y Mi panel ↔ cuenta, chat, postulaciones y citas.
