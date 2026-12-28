# Reglas de Solicitudes, Empleos y Promociones

Fecha: 2026-12-28. Para que nadie se quede sin respuesta. Cada regla tiene su interruptor en `publication_rules` (SQL 936), apagado por omisión. Sin la tabla, o si no se puede leer, todo sigue como antes.

```sql
select public.publication_rule_set('channel','on');   -- encender
select public.publication_rule_set('channel','off');  -- regresar
select rule, state, since from public.publication_rules order by rule;
```

Las páginas miran el interruptor una vez por minuto. `since` es el momento en que se encendió: ningún recordatorio mira algo anterior. Apagar y volver a encender empieza a contar de nuevo.

## `channel`: el botón principal

| Quien mira y quien recibe | Botón principal |
|---|---|
| Los dos usan la app móvil | Mensajes |
| Uno de los dos solo usa la web, o no hay sesión | WhatsApp |
| No hay número de WhatsApp | Mensajes |
| La conversación está bloqueada | Mensajes, sin WhatsApp |

"Usa la app" es una instalación con avisos activos vista en los últimos 30 días, como ya se medía. Lo decide el servidor (`src/lib/direct-chat/availability.ts`, `src/lib/projects/canal-elegida.ts`) y solo contesta qué botón sale, nunca por cuál de los dos.

- Vale en empleos, promociones y la solicitud ya elegida. En esta, el otro canal queda como segundo botón. El perfil de un profesional y la búsqueda no cambian.
- La postulación y la propuesta se siguen guardando en ContrataCR, sin importar el canal.
- La pregunta sobre un empleo publicado por un cliente va por WhatsApp: una conversación exige un profesional en un lado (`direct_conversations.professional_id` es obligatorio) y aquí puede no haberlo. Cambiarlo es cambiar el modelo de conversaciones, sus permisos y sus copias.

## La ronda: `proposals`, `jobs`, `expired`, `messages` y `stale`

Va con la de `avisos-que-faltaron.yml` (8, 12 y 16 horas), después de ella. Necesita la SQL 937, que guarda lo que hizo; sin esa tabla no envía nada.

| Regla | Qué mira | Qué hace |
|---|---|---|
| `proposals` | Solicitud abierta con propuestas de hace 48 horas, sin elegir y sin que el cliente le haya escrito a ese profesional | Un recordatorio por solicitud |
| `jobs` | Empleo publicado con una postulación sin revisar por 7 días y sin que su dueño haya hecho nada con el empleo | Pregunta "¿Sigue disponible?". Siete días después, si la pregunta le llegó y no hubo ninguna actividad suya, lo pone en pausa y avisa a los dos lados |
| `expired` | Empleo o promoción cuyo último día fue ayer | Un aviso con "Volver a publicar" |
| `messages` | Conversación de una solicitud, un empleo o una promoción con un mensaje de hace 48 horas sin leer, o leído por alguien que nunca contestó | Un recordatorio por asunto |
| `stale` | Solicitud abierta con 30 días sin movimiento; una propuesta reciente cuenta como movimiento | La cierra y avisa al cliente y a quienes enviaron propuesta |

Límites, iguales para todas:

- Un correo por persona y por día, con todo lo suyo junto. Los recordatorios que ya existían (postulación a las 48 horas y cotización) cuentan como el correo del día. El primer aviso de algo nuevo no espera.
- Cada asunto se recuerda una vez. Si el correo no pudo salir, se intenta en la ronda siguiente.
- De 8 a. m. a 5 p. m. de Costa Rica, aunque GitHub arranque tarde. 60 personas por ronda como máximo; el resto espera.
- Quien pidió no recibir correos no los recibe. Lo que nadie le había avisado queda en Notificaciones.
- Solo cuenta lo que llegó después de encender la regla.

La pausa es prudente: si la persona abrió la app, entró, miró algo, escribió, editó el empleo o movió una postulación, no se pausa; si no se puede saber, tampoco. Responder o volver a publicar está en `/empleos/<id>/disponible`, con un toque. Abrir el enlace no cambia nada. Un empleo que se preguntó no se vuelve a preguntar.

**Lo vencido no se toca**: ya sale de los tableros por su fecha. Una publicación sin fecha de una cuenta inactiva tampoco se quita, porque puede seguir vigente; queda en la lista de Analítica.

**Las solicitudes viejas** (las que cumplieron los 30 días antes de encender `stale`) se siguen cerrando cuando el cliente abre su lista.

## `closing_email`

Quien no eligieron, quien tenía una propuesta en una solicitud que se cerró y quien se postuló a un empleo que se cerró ya recibían el aviso en Notificaciones. Con la regla encendida, si no usan la app también les llega por correo.

## Qué se ve en Analítica

Analítica, pestaña Contactos, bloque "Respuestas en solicitudes, empleos y promociones" (`src/lib/admin/publication-answers.ts`): siempre las últimas 4 semanas, sin cuentas de administradores ni de prueba. Por sección, lo publicado y cuánto recibió contacto, propuestas o postulaciones, conversaciones, toques a WhatsApp, lo que quedó sin contestar a las 48 horas y a los 7 días (de lo que ya cumplió ese tiempo) y el tiempo típico hasta la primera respuesta. Debajo, lo que está sin contestar hoy con su enlace, las publicaciones sin fecha de cuentas sin actividad, qué reglas están encendidas y qué envió o pausó la ronda. No depende de ningún interruptor: solo lee.

Lo que se contesta por WhatsApp no se puede ver, así que puede salir sin contestar. Los toques a WhatsApp son de quienes aceptaron las estadísticas. Una parte que no se pudo leer lo dice; nunca sale como cero.

## Qué queda registrado

`publication_round_log`: la regla, qué se hizo, la publicación, la persona, por dónde y cuándo. Sin nombres, textos ni correos. La respuesta de la ronda solo trae cantidades.

## `whatsapp_backup`: respaldo por WhatsApp en solicitudes nuevas

Con la regla encendida, el formulario agrega una frase antes de publicar: "Si en 3 días no contesta una propuesta, ese profesional podrá escribirle por WhatsApp". Solo si la frase estuvo en pantalla se guarda, en `request_whatsapp_backup` (SQL 938), que la solicitud nació con esa condición. Las demás conservan lo que se les prometió: el teléfono es privado hasta que el cliente elija.

El permiso lo comprueba el servidor cada vez (`src/lib/projects/respaldo-whatsapp.ts`, desde `/api/contact/project-lead`): la solicitud nació así, sigue abierta y sin elegido; la propuesta es de quien pide el número, espera desde hace 3 días y el cliente no le ha escrito después; ninguna de las dos cuentas está cerrada, la del profesional no está suspendida ni restringida, y ninguno bloqueó al otro. Si algo no se puede comprobar, no se entrega. No permite llamadas. La ronda le avisa al profesional una vez, cuando ya puede escribir.

Al apagar la regla nadie más recibe un número por este camino. **Antes de encenderla** hay que cambiar los textos de ayuda que dicen que el teléfono es privado hasta elegir: `faq6A` y `publishStep1Body` en `messages/`, y las respuestas del asistente (`src/lib/asistente/temas.ts`, `limites.ts`, `sobre-el-sitio.ts`, `respuestas-verificadas.ts`).
