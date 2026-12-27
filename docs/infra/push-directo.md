# El aviso al teléfono, de D1 directo a su objeto

Fecha: 2026-12-27. **Apagado y nada aplicado.** SQL 923, D1 `0066`. Une dos cosas ya hechas: los avisos que D1 guarda primero (`avisos-primero-d1.md`) y la cola en objetos (`push-do.md`). Es el "siguiente paso" de la sección 8 de ese documento.

## 1. Por qué esta parte

Del punto 6 de `salida-de-supabase.md`, sección 10:

| Parte | Decisión |
|---|---|
| Avisos al teléfono de lo que avisa el sitio (`avisar()`) | **Esta entrega.** Aun con la cola en objetos, cada push pasaba por la cola de Supabase |
| Correo y su cupo | Fuera. La cola guarda la dirección y el texto, y la reserva decide con cuentas, bajas y campañas en una sola transacción. Se muda con las cuentas (`correo-do.md`, sección 6) |
| Avisos de mensajes | Fuera. Nacen con el mensaje, en una fila por conversación que cambia. Van cuando mande el objeto del mensaje |
| Respuesta de soporte, pregunta sobre un servicio y correo de verificación enviado | Fuera. Se guardan junto con lo que hacen; separarlos agrega consultas y no quita ninguna. Van con la escritura de cada uno |
| Pro | Fuera, va aparte |

Los que quedan fuera siguen por la cola de siempre. También los del equipo y los de una vez en la vida, que nunca van primero a D1.

## 2. Cómo funciona

1. D1 guarda en una transacción el aviso, su nota para Supabase y, si la persona tiene la aplicación, el push en `push_dues`.
2. Supabase recibe el aviso y, **en la misma transacción**, cierra su fila de la cola: es del objeto (`en_objeto`), o no hay teléfono (`suppressed`).
3. El sitio se lo da al objeto de esa persona y borra la deuda. Lo que no se pudo dar lo da la tarea del minuto.
4. Antes de enviar, el objeto pregunta una sola vez (`push_ask`): si el push es suyo, el aviso, la cuenta y los teléfonos.

**Una sola vez.** Quien mete el aviso en Supabase decide de quién es el push. Si D1 guardó y no contestó, el aviso entra por el otro camino, lo envía la cola, y el objeto recibe "no es suyo".

| Se corta | Qué pasa |
|---|---|
| Supabase caída | El push espera en D1 hasta que el aviso llegue. Pasadas 6 horas ya no suena, como hoy |
| El objeto no contesta | Se repite al minuto. Repetir no cambia nada: conoce cada push por su número |
| D1 no contesta | Guarda y envía Supabase, como siempre |
| Teléfono registrado hace un momento | La copia no lo sabe, Supabase sí: lo envía la cola |
| Falta la 923 | Lo envía la cola |

El número de estos push es un UUID de versión 8; los de la cola son versión 4. Así se distinguen también con todo apagado. El Worker del objeto no cambia: no hay que desplegarlo otra vez.

## 3. Datos y permisos

- **A D1 van** el identificador de las cuentas con la aplicación (`app_phone_accounts`, área `aparatos`) y, mientras espera, el del aviso y el de su persona. Nunca un token, un aparato, un número o una hora de uso.
- Los tokens salen de Supabase al enviar y no llegan al objeto, a D1 ni a los registros.
- `push_ask` solo contesta si el push, el aviso y la persona son del mismo; si no, `own: false` y nada más. De una cuenta deshabilitada no da teléfonos.
- Funciones y vista: solo la llave de servicio, con `search_path` fijo. La ruta pide el secreto de la cola.
- Si la persona borra el aviso, o se elimina la cuenta, el push que esperaba se va con él.

Pruebas: `tests/direct-chat/push-directo.test.mjs`, con el objeto real en workerd, la ruta y el SQL reales y el proveedor inventado.

## 4. Consultas a Supabase

Contadas en la prueba (`COUNT=1`), de un aviso solo, desde que se guarda en D1 hasta que suena:

| | Cola en objetos | Directo |
|---|---|---|
| Persona con la aplicación | 10 | **2** |
| Persona sin la aplicación | 7 | **1** |

La que queda siempre es guardar el aviso. Con muchos a la vez, la cola reparte parte de su costo entre 25; leído en el código, por persona con la aplicación son unas 4 contra 1. En los dos casos, el guardado va en grupos de 50. Copiar `aparatos` entra en la pregunta única del minuto. Además suena al momento: ya no espera la tarea del minuto.

## 5. Encender en test

Antes: `NOTICES_D1_WRITE=1` con `scope` de `avisos` en `chosen` o `all`, y `PUSH_COLA_DO=1`, funcionando. Esta última puede ir dentro de `D1_SWITCHES` (`push-do.md`).

1. Desplegar este código en los tres Workers.
2. `0066` en D1 y 923 en Supabase (necesita 807, 813, 845 y 848). Nada cambia.
3. Agregar a `D1_SWITCHES`: `APP_PHONES_D1_SYNC=1`. Desplegar, esperar `complete=1` y comparar:
   `node scripts/data-d1/compare.mjs --project=<ref de test> --areas=aparatos` en `0 differences`.
4. Agregar `APP_PHONES_D1_READ=1` y desplegar.
5. **Comparar.** Envía la cola y D1 solo cuenta: `update copy_state set v='compare' where area='avisos' and k='push'`. Unos minutos después de varios avisos:
   `select k,v from copy_state where area='avisos' and k like 'push_%'`

| Cuenta | Qué es | Qué se espera |
|---|---|---|
| `push_same` | los dos dicen lo mismo | casi todo |
| `push_only_db` | D1 no sabía de un teléfono | muy pocas; encendido, las envía la cola |
| `push_only_d1` | el teléfono se quitó | muy pocas; encendido, no suena |
| `push_other` | el aviso no tiene exactamente un push | 0 |
| `push_gone` | el aviso ya se borró | las que sean |

6. Encender: `update copy_state set v='1' where area='avisos' and k='push'`. Con un teléfono: un aviso, un sonido. En `notification_push_outbox` la fila queda `delivered`, con `en_objeto` y `attempts` en 0.

## 6. Regresar

- **De inmediato, sin desplegar:** el mismo `update` con `v='0'`. Lo nuevo va por la cola; lo que ya estaba en D1 o en un objeto lo termina el objeto.
- **Antes de apagar `PUSH_COLA_DO`:** `push` en `0` y `select count(*) from push_dues` en 0. Si se apaga antes, lo que ningún objeto recibió vuelve a la cola; lo que quizá recibió no se repite, y podría no sonar.
- **Quitar todo:** `push` en `0`, `push_dues` vacía, las dos variables en `0`, desplegar y esperar 6 horas. Después `docs/infra/rollback/923_push_from_d1.sql`, antes que las de la 848 y la 845, y `d1_0066_push_from_d1.sql`.

## 7. Sin comprobar

Supabase y D1 alojadas, sus tiempos y dos conexiones de verdad a la vez; teléfonos; el Worker compilado y su tamaño; cuántos avisos por día pasan por aquí.
