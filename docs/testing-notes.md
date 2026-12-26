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

## El permiso de Pro en una sola pregunta (2026-12-26, apagado; `PRO_PERMISSION_ONE_QUESTION` y `pro_permission_state`, `docs/infra/pro-permiso-una-pregunta.md`)
