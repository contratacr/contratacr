# Historial de versiones móviles

Mantener este registro antes de cada envío a App Store y Google Play. Confirmar los datos en la tienda al publicar: versión pública, número de compilación nativa, plataforma, commit, fecha y estado, pruebas realizadas y texto exacto de novedades por idioma. Los despliegues de la web compartida se registran aparte; no representan una nueva versión de tienda.

## Registro inicial confirmado por la captura del usuario

### iOS 1.0.10

La captura del historial de App Store muestra esta versión publicada. La fecha exacta, compilación y commit de ese binario deben recuperarse de App Store Connect antes de completar esos campos; no deducirlos de «hace 11 horas».

Novedades en español mostradas:

> Ahora recibes las notificaciones de tus mensajes y proyectos en el iPhone, y puedes guardar tu contraseña al ingresar. Además, mejoras de seguridad y estabilidad.

### iOS 1.0.8

Primera versión visible en el historial de la captura. Sin texto de novedades. Apple indica que el campo «What's New in this Version» no está disponible para la primera versión de una app; es obligatorio para las posteriores. La fecha exacta, compilación y commit del binario quedan pendientes de confirmar.

Fuente: https://developer.apple.com/help/app-store-connect/reference/app-information/platform-version-information/

## 1.0.14: notas de voz y dictado (enviada el 26 de diciembre de 2026)

- Plataforma y versión pública: iOS 1.0.14 y Android 1.0.14.
- Compilación nativa: iOS 20; Android versionCode 19 (SHA-256 del AAB `62e1ac48190aa1edcd09d51cdc4b599bd34e3d1286054f11c21383c1acf255b7`).
- Estado: enviadas a revisión. iOS sale sola al aprobarse («Waiting for Review»). En Android se envió el lanzamiento completo en producción junto con la declaración de seguridad de los datos.
- Declaraciones: audio usado solo para que la app funcione, ligado a la cuenta, sin rastreo. En Google Play: se recoge, no se comparte, es opcional.
- Pendiente en Google Play: la declaración de ID de publicidad dice que la app lo usa y el binario no lleva ese permiso. Se publicó sin el permiso y la declaración no se cambió.
- Novedades ES, iOS: "Ahora puede dictar en vez de escribir y enviar notas de voz en Mensajes."
- Novedades ES, Android: "Ahora puede dictar en vez de escribir y enviar notas de voz en Mensajes. También puede abrir los ajustes de notificaciones desde la app."

## Plantilla para próximos envíos

- Plataforma y versión pública:
- Compilación nativa:
- Commit del binario:
- Estado y fecha exacta de publicación:
- Pruebas y evidencia:
- Novedades ES (texto enviado):
- Novedades EN (texto enviado, si corresponde):

No anunciar cambios que todavía no se hayan incluido y probado. No cambiar la numeración publicada para que empiece en 1.0.0. Mantener números ascendentes y separar el número de versión del número de compilación.
