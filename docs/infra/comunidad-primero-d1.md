# Preguntar, contestar y "Estoy aquí", primero en D1

Fecha: 2026-12-27. **Apagado y nada aplicado.** Es lo que cualquier persona con cuenta deja en la ficha de un negocio. SQL 920 y 921, D1 `0065`. Mismo patrón que `escrituras-d1.md` y que las respuestas del negocio (`lo-del-dueno-primero-d1.md`, sección 9).

## 1. Por qué este grupo

De las escrituras que faltan, es el único grupo que no lleva teléfonos ni correos, no toca cuentas ni Pro y no necesita copiar tablas nuevas. Reclamos, reservas, reseñas sin cuenta, contacto y anuncios propios esperan a que se decida dónde viven sus datos; soporte y cotizaciones van con los mensajes; el correo se queda hasta la noche del cambio (`correo-do.md`).

Con esto, lo que las personas escriben en el área `preguntas` pasa primero por D1. Quedan en Supabase: los reportes, lo que decide el equipo y lo que contesta un empleado desde el espacio Pro de un negocio.

## 2. Cómo funciona

- **D1 acepta lo claro:** ficha pública, persona que no maneja el negocio, pregunta publicada y de esa ficha, y los topes que puede contar. Lo demás lo contesta la función de siempre (`dir_question_ask`, `dir_answer_post`, `dir_place_checkin`).
- **Supabase lo decide otra vez al recibirlo** (920). Quien escribe espera ese envío: si no se acepta, recibe el error de siempre en ese momento.
- **Si Supabase no contesta,** queda en D1, se ve en la ficha y se envía después. Si entonces lo rechaza, sale de la ficha y la persona recibe un aviso, una vez y sin el motivo.
- **Si D1 no contesta,** guarda Supabase, como hoy.
- **Una sola vez:** la misma acción repetida, a la vez o después, es una. Una visita es una por persona, lugar y día; si se confirma con la ubicación, se queda confirmada.
- **Orden:** nadie contesta ni reporta una pregunta que Supabase todavía no tiene: primero se envía. Si se está enviando, se pide intentar de nuevo.

**Qué guarda D1**

| Dato | En D1 |
|---|---|
| Nombre de quien pregunta o contesta | Lo pone Supabase al recibirlo. Mientras tanto se lee "Persona usuaria de ContrataCR" |
| Quién lo escribió | No va en la copia. Queda un día en lo que hizo (`first_actions`), y sale con la cuenta |
| Dónde estaba la persona | Nunca. Solo si estaba a menos de 200 m |

## 3. Permisos

Pruebas en `tests/direct-chat/comunidad-primero-d1.test.mjs`, con la ruta y el SQL reales, apagado, comparando y encendido.

| Caso | Resultado |
|---|---|
| Sin sesión / desde otro sitio | 401 / 403 |
| Cuenta deshabilitada | 403 en las tres. En "Estoy aquí", con la 921 |
| Deshabilitada mientras lo suyo espera | se rechaza al llegar |
| Otra persona, con el identificador de una pregunta o respuesta ajena | se rechaza; la ajena no cambia |
| Quien maneja el negocio | no pregunta ni se visita; contesta como negocio, por su propio camino |
| Un cliente | nunca contesta como negocio |
| Desde el espacio Pro de otro negocio | decide Supabase, por el rol |
| Visitas de otra persona | no se ven |
| Funciones de la 920 | solo la llave de servicio |

## 4. Consultas a Supabase

Contadas al correr las rutas, sin la revisión de la sesión:

| Acción | Sin copia | Con la copia | D1 primero |
|---|---|---|---|
| Preguntar | 2 | 4 | **1** |
| Contestar sin ser el negocio | 4 | 6 | **1** |
| "Estoy aquí" | 1 | 3 | **1** |

La tarea del minuto hace una pregunta más, solo a D1. El valor está en no depender de que Supabase conteste: son acciones poco frecuentes y no bajan la carga.

## 5. Encender en test

Con `resenas`, `ficha` y `preguntas` copiadas y leídas, y `QUESTIONS_D1_WRITE=1` (916, 917 y `0055`). No hay variables nuevas.

1. Desplegar este código en los tres Workers.
2. `0065` en D1, y 920 y 921 en Supabase, en ese orden. La 921 rige al aplicarla; lo demás sigue apagado.
3. `node scripts/data-d1/compare.mjs --project=<ref de test> --areas=resenas,ficha,preguntas` en 0.
4. **Comparar.** Supabase guarda como siempre y D1 solo cuenta qué habría dicho:
   `update copy_state set v='compare' where area='preguntas' and k in('asks','visits')`
5. Usar las tres acciones y mirar:
   `select k,v from copy_state where area='preguntas' and (k like 'asks_%' or k like 'visits_%')`

| Cuenta | Qué es | Qué se espera |
|---|---|---|
| `_same` | los dos dijeron lo mismo | casi todo |
| `asks_db_no` | D1 habría dicho que sí y Supabase dijo que no | solo contestar la pregunta propia, los topes por persona y cuentas deshabilitadas: la copia no dice quién escribió |
| `visits_db_no` | lo mismo en las visitas | solo cuentas deshabilitadas |
| `_d1_no` | Supabase aceptó y D1 no lo tenía claro | pocas: iría por Supabase |
| `visits_other` | otra confirmación u otras promociones | 0 |

6. Encender, primero `visits` y después `asks`: `update copy_state set v='1' where area='preguntas' and k='visits'`.

**No encender antes de la 920:** lo guardado esperaría en D1 hasta que se aplique.

## 6. Regresar

El mismo `update` con `v='0'`: inmediato, sin desplegar, y lo que espera se envía igual. Con despliegue, `QUESTIONS_D1_WRITE=0` (no borrarla), que apaga también las respuestas del negocio.

Quitar el SQL, con los dos en `0` y `select count(*) from pending_writes where area='preguntas'` en 0: `921_closed_accounts_do_not_check_in.sql` (en cualquier momento), `920_community_from_d1.sql` y `d1_0065_community_first.sql`, antes que las de la 917, la 916 y la `0055`.

## 7. Sin comprobar

Supabase alojado, D1 remota y sus tiempos, dos conexiones de verdad a la vez, y las pantallas en un navegador. Las restricciones temporales de una cuenta (261) no se revisan al preguntar, contestar ni visitar, igual que hoy: si deben aplicarse, es una regla nueva y va aparte.
