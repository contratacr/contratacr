# Notas para el testing manual (directorio estilo Yelp + Pro estilo Houzz)

Lista viva de QA manual de todo lo que NO está en producción todavía. Solo se ve con las banderas del directorio y de Pro encendidas (`DIR_ENABLED`, `PRO_UI_ENABLED`, `PHONE_DIRECTORY_HEADER`, etc.). Regla del dueño: "Todo lo que vamos agregando o quitando hay que ir haciendo notas para el testing de más adelante."

Fuente: `git log --since=2026-11-19` en `~/dl/pro-run` (556 commits). Última revisión de esta lista: 2026-11-27, hasta el commit `9b770fcea`.


## Medición de pantallas en grupo (2026-12-26, apagado; `USAGE_SCREENS_D1_WRITE`, `docs/infra/eventos-en-grupo.md`, sección 8)

- [ ] Apagado: el uso por aparato del panel sigue sumando como antes.
- [ ] Encendido: aceptar las estadísticas, abrir tres páginas y entrar con una cuenta. En uno o dos minutos el panel muestra una sesión, esas pantallas y una entrada, sin repetir.
- [ ] Encendido: sin aceptar las estadísticas no se cuenta nada.
- [ ] Encendido: abrir páginas sin sesión y entrar con una cuenta del equipo. Esas pantallas no aparecen en el panel.
- [ ] Apagar desde D1 (`screens` en `off`): lo siguiente se cuenta al momento.

## Mensajes sin leer desde la copia (2026-12-26, apagado; `CHAT_UNREAD_D1`, `docs/infra/sin-leer-d1.md`)

Con dos cuentas, cada una en su navegador:

- [ ] Una manda un mensaje: el número de la otra sube igual de rápido que hoy, también al recargar.
- [ ] La otra abre la conversación: el número baja y no vuelve a subir al recargar ni al cambiar de página.
- [ ] Marcar como no leída, archivar, borrar y bloquear: el número cambia al momento.
- [ ] Una propuesta y una postulación con chat también suben el número de quien las recibe.
- [ ] Quien envió ve "recibido" cuando la otra persona tiene el sitio abierto, sin abrir la conversación.
- [ ] Con `scope` en `off`, todo sigue igual.

## Conversación abierta desde su objeto (2026-12-26, apagado; `MENSAJES_DO_READ`, `docs/infra/mensajes-do.md`, sección 11)

Con dos cuentas y la misma conversación abierta en las dos, esperar unos 5 minutos y después:

- [ ] Mandar, responder citando, editar, eliminar para todos y eliminar para mí: la otra pantalla cambia igual de rápido que hoy, sin repetir ni perder nada, y en el mismo orden.
- [ ] Una foto y una nota de voz se ven y se oyen, también al volver a la pestaña después de unos minutos.
- [ ] Los vistos aparecen; al apagar las confirmaciones de lectura desaparecen en la siguiente lectura, y al encenderlas vuelven.
- [ ] Bloquear desde el chat y desde el perfil: la conversación sale de la lista de la otra persona al momento y no puede escribir.
- [ ] Eliminar la conversación de un lado: ese lado ya no la abre; el otro la conserva.
- [ ] Mandar un mensaje no se siente más lento.
- [ ] Con `read` en `off`, todo sigue igual.

## El permiso de Pro en una sola pregunta (2026-12-26, apagado; `PRO_PERMISSION_ONE_QUESTION` y `pro_permission_state`, `docs/infra/pro-permiso-una-pregunta.md`)

- [ ] Apagado: todo Pro igual que antes para el equipo.
- [ ] Con la 851 aplicada y la variable encendida, interruptor en `off`: todo igual.
- [ ] Interruptor en `all`, con una cuenta del equipo: abrir Inicio, Solicitudes, Citas, Facturación, Pagos, Archivos, Equipo y un trabajo. Todo carga y se puede guardar, como antes.
- [ ] Encendido: una cuenta que no es del equipo recibe la misma página de "no disponible" que antes.
- [ ] Encendido: cerrar la sesión en otra pestaña y guardar algo. Pide entrar de nuevo, como antes.
- [ ] Encendido: una cuenta del equipo sin pasar el segundo factor no entra a Pro.
- [ ] Encendido: quitarle el rol del equipo a una cuenta de prueba con Pro abierto. El pedido siguiente ya no entra.
- [ ] Cuando Pro esté abierto a más personas (`PRO_ACCESS=all`): un dueño con Pro entra; sin membresía, con la cuenta cerrada o con el negocio suspendido, no. Apagar la membresía de una cuenta de prueba: el pedido siguiente ya no entra.
- [ ] Con equipo de un negocio: cada rol ve y cambia lo mismo que antes, y a quien se saca del equipo no le queda acceso en el pedido siguiente.
- [ ] Apagar con `update public.pro_permission_state set v='off' where k='scope';` con Pro abierto: todo sigue igual, sin recargar.

## Mensajes abiertos sin ningún canal: repaso de respaldo (2026-12-26, apagado; `CHAT_FALLBACK_POLL`, `docs/infra/mensajes-repaso-de-respaldo.md`)

- [ ] Apagado: Mensajes igual que antes.
- [ ] Encendido y con la conexión normal: Mensajes igual que antes. En la pestaña de red no aparece ningún pedido cada 30 segundos.
- [ ] Encendido, con el tiempo real bloqueado (bloquear los WebSocket en las herramientas del navegador) y una conversación abierta: otra cuenta le escribe. El mensaje aparece en unos 30 segundos, sin salir ni volver, una sola vez.
- [ ] Así mismo, varios mensajes seguidos: aparecen todos, en orden y sin repetirse. La campana y el aviso del teléfono llegan una vez por mensaje, como antes.
- [ ] Así mismo, cambiar a otra pestaña cinco minutos: en la pestaña de red no hay pedidos mientras está oculta. Al volver se actualiza de inmediato.
- [ ] Quitar el bloqueo: al reconectar se actualiza y los pedidos cada 30 segundos se detienen.
- [ ] La misma cuenta en dos pestañas con el bloqueo: el mensaje aparece una vez en cada una.

## Mensajes abiertos: volver a leer sin lo que sobra (2026-12-25, apagado; `CHAT_LEAN_REREAD` y `chat_reread_state`, `docs/infra/mensajes-relectura.md`)

- [ ] Apagado: Mensajes igual que antes, en computadora y en teléfono.
- [ ] Encendido: dos cuentas con la misma conversación abierta. Un mensaje nuevo aparece en el mismo tiempo que antes, con su «recibido» y su «visto».
- [ ] Encendido: editar y eliminar un mensaje. La otra persona lo ve como antes. "Eliminar para mí" no vuelve a mostrar el mensaje al recargar.
- [ ] Encendido: la misma cuenta en dos pestañas. Archivar la conversación en una: en la otra sigue abierta, con el nombre y la foto de siempre, y se puede seguir escribiendo.
- [ ] Encendido: la otra persona bloquea la conversación que usted tiene abierta. El cuadro para escribir se cierra como antes.
- [ ] Encendido: marcar como no leído y volver a abrir. El globo baja como antes.
- [ ] Encendido: cortar la conexión un minuto y volver. Aparecen todos los mensajes que llegaron, una vez y en orden.
- [ ] Encendido: una conversación con varias fotos. Se ven todas, y una retenida por el equipo no se muestra.
- [ ] Apagar desde D1 (`scope` en `off`) con Mensajes abierto: todo sigue igual, sin recargar.

## Sesión confirmada sin Supabase (2026-12-25, apagado; `SESSIONS_D1_*`, `docs/infra/sesion-en-d1.md`)

- [ ] Apagado: entrar, navegar, Mi panel, mensajes, notificaciones, publicar y cerrar sesión. Todo igual que antes.
- [ ] Encender con una sesión abierta en computadora y teléfono: nadie tiene que volver a entrar. Regresar (`scope` en `off`): tampoco.
- [ ] Encendido: cerrar la cuenta en un aparato. En el otro, al cambiar de página, ya aparece cerrada. Entrar de nuevo la reactiva.
- [ ] Encendido: cambiar la clave en un aparato. El otro queda afuera al cambiar de página.
- [ ] Encendido: recuperar la clave con el enlace del correo, con otro aparato adentro. El otro queda afuera al cambiar de página.
- [ ] Encendido: activar la verificación en dos pasos. El otro aparato pide el código. Desactivarla: deja de pedirlo.
- [ ] Encendido: quitar el rol de administración a una cuenta de prueba. El panel deja de abrir al momento.
- [ ] Encendido: dos pestañas abiertas más de una hora. Las dos siguen adentro.
- [ ] Encendido: cambiar el nombre o la foto. La barra lo muestra en ese aparato.

## Tareas programadas con una sola pregunta (2026-12-25, apagado; `CRON_ONE_QUESTION`, `docs/infra/tareas-con-una-pregunta.md`)

- [ ] Encendido: escribirle un mensaje a otra cuenta con la aplicación cerrada. Suena una vez, en el mismo tiempo que antes.
- [ ] Encendido: un correo que no sale al momento (una reserva, un código de reclamo) llega una vez.
- [ ] Encendido: cambiar un negocio o un perfil. Se ve en la lista en uno o dos minutos, como antes.
- [ ] Encendido: el recordatorio de una cita llega a su hora.
- [ ] Apagar desde D1: todo sigue igual.
- [ ] Conversiones (849, sin interruptor): publicar una promoción con la medición aceptada. Se registra una vez, como antes.

## Mensajes o WhatsApp en el botón, desde D1 (2026-12-25, apagado; `REACH_D1_*`, `docs/infra/alcance-d1.md`)

- [ ] Encendido: en resultados, ficha, empleos y promociones, el botón es el mismo que antes, con un profesional que usa la aplicación y con uno que no.
- [ ] Encendido: un profesional entra a la aplicación por primera vez. En unos dos minutos su botón pasa a Mensajes.
- [ ] Encendido: bloquear a un profesional y volver a su ficha. El botón lleva a Mensajes, nunca a WhatsApp. Desbloquearlo: vuelve a como estaba.
- [ ] Encendido: con otra cuenta en el mismo navegador, ese bloqueo no se nota.
- [ ] Apagar desde D1: todo sigue igual.

## Foto y negocio de la barra desde D1 (2026-12-25, apagado; `BAR_D1_*`, `docs/infra/barra-d1.md`)

- [ ] Encendido: la barra sale con la misma foto y el mismo nombre que antes, en una cuenta con ficha y en una sin ficha, sin parpadeo.
- [ ] Encendido: cambiar la foto y el nombre del negocio. La barra lo muestra al momento, y también al recargar.
- [ ] Encendido: cambiar el nombre del negocio desde el asistente. Al recargar, la barra ya lo muestra.
- [ ] Encendido: verificar la cédula y publicar una promoción enseguida. Ya no sale el aviso de cuenta sin verificar.
- [ ] Encendido: registrarse como profesional. La barra ofrece Mi panel, no "Ofrecer mis servicios".
- [ ] Encendido: cerrar la sesión y entrar con otra cuenta en el mismo navegador. No queda nada de la anterior.

## Cuentas en Cloudflare (2026-12-25, sin conectar; `docs/infra/cuentas-d1.md`)

Nada que probar en pantalla todavía: ninguna ruta lo usa. La lista de formas de entrar, antes, después y al regresar, está en la sección 8 de ese documento.

- [ ] Publicar, editar, pausar, cerrar y eliminar un empleo, una promoción y una solicitud: sin cambios (se decidió no mudarlos todavía, `docs/infra/publicaciones-primero-d1.md`).

## Avisos primero en Cloudflare (2026-12-25, apagado; `NOTICES_D1_WRITE`, `docs/infra/avisos-primero-d1.md`)

- [ ] Apagado: campana, número, abrir un aviso, marcar todos y borrar. Todo igual que antes.
- [ ] Encendido para una cuenta: el número baja al leer y no vuelve a subir al cambiar de página, recargar o abrir otra pestaña.
- [ ] Encendido: le escriben cinco mensajes seguidos en un chat. Un solo aviso en la campana, con el último texto, y el número correcto. Al abrir el chat queda leído.
- [ ] Encendido: marcar como leído un aviso de chat justo cuando llega otro mensaje. El nuevo queda sin leer.
- [ ] Encendido: una postulación, una respuesta de soporte y una reseña. Un aviso y un push de cada una.
- [ ] Encendido para una cuenta y no para otra: publicar algo que avise a las dos. Cada una lo recibe una vez.
- [ ] Una cuenta del equipo: la campana y los avisos del panel, igual que antes.
- [ ] Regresar a esa cuenta (`first=0`) y a todas (`scope` en `off`): no falta ni se repite ningún aviso, y lo leído sigue leído.
- [ ] Cerrar y eliminar una cuenta encendida: no queda nada suyo en la base `datos`.
