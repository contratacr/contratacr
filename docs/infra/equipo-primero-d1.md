# Tres decisiones del equipo, primero en D1

Fecha: 2026-12-30. Escrito y probado en local. **Nada aplicado ni encendido.** Usa la cola cifrada de `negocio-primero-d1.md`; aquí solo está lo que cambia.

## 1. Qué cubre

Variable `TEAM_D1_WRITE`, interruptor `first:team` (`0`, `compare` o `1`). Solo la cola del directorio, `/api/admin/directorio`:

| Decisión | Se guarda aquí | Va siempre a Supabase |
|---|---|---|
| Reclamo de un negocio | aprobar o rechazar uno con documentos o cédula jurídica, si nadie administra el negocio | una disputa, uno con código, uno por vencer |
| Reseña y respuesta del negocio | ocultar, restaurar, descartar los reportes | lo que escribió quien decide, o de un negocio que administra |
| Reporte de un negocio | rechazarlo, u ocultar, cerrar o retirar el negocio | corregir datos y cambiar de sección |

Si Supabase no contesta, quien decide lee "Decisión guardada. Se aplicará y quedará en el historial en unos minutos." y ya no la ve en su cola. **Hasta que llega, el sitio sigue como estaba:** una reseña que se oculta se sigue viendo esos minutos.

## 2. Reglas propias

- **El segundo paso no se salta.** Antes de guardar nada, la ruta comprueba la sesión con `getApiAdmin`: cuenta abierta, administrador y segundo paso hecho. Eso se pregunta a las cuentas: con Supabase caído del todo, nadie decide. Al llegar, la función 986 mira otra vez que siga siendo administrador, con la cuenta abierta y su segundo factor registrado. Si no, no se aplica y se le avisa una vez.
- **La auditoría no cambia de lugar.** `dir_moderation_log` lo escribe la misma función de siempre, en la misma transacción que la decisión, con su motivo. Repetida, queda una sola vez. El motivo espera cifrado; nunca queda en un registro.
- **Dos administradores sobre lo mismo:** la que esperaba va primero, y la otra recibe el aviso de que ya cambió. Los demás del equipo la ven en la cola hasta que llega.
- **Lo apartado** vuelve a verse en la cola de todos, para decidir de nuevo.
- La hora de la decisión en el historial es la de llegada.

**No pasa por aquí:** reportes de personas y sanciones, archivos retenidos, identidad, cuentas y permisos. Por qué: `estados-primero-d1.md`, sección 9. Tampoco lo que el equipo contesta en soporte, ni fotos, precios, preguntas, eventos y marcas del directorio.

## 3. Encender en test

Necesita la base cifrada (`datos-de-contacto.md`), las copias `resenas`, `ficha`, `negocio`, `preguntas`, `colas`, `reclamos` y `avisos`, y `RATE_LIMIT_DO=on`.

1. Publicar el código. No cambia nada.
2. Supabase: **986**, después de la 842.
3. La base cifrada: **0010**.
4. `TEAM_D1_WRITE=1` en `D1_SWITCHES`, y publicar.
5. `update contact_state set v='compare' where k='first:team'` y decidir en la cola del directorio. Con 10 iguales o más y ningún `team_db_no`: `v='1'`.

`uso-real-en-test.mjs` conoce el interruptor, pero no decide solo: se hace a mano, con una cuenta del equipo.

## 4. Volver

`update contact_state set v='0' where k='first:team'`, de inmediato. La variable pasa a `0`, no se quita, hasta que no quede ninguna fila de `team` en `sealed_writes`. Con la tabla vacía: `docs/infra/rollback/986_team_decisions_from_d1.sql` y `d1_contacto_0010_team_first.sql`.

## 5. Pruebas

`node --test tests/direct-chat/equipo-primero-d1.test.mjs` (8), con la ruta, la comprobación de administrador y el SQL reales en memoria: iguales con todo apagado, en `0`, comparando y encendido, con el mismo historial; sin respuesta, con error y respuesta perdida; sin sesión, persona corriente, dueño, sin segundo paso, sin factor, prueba de otra cuenta, suspendido y quien dejó de ser administrador, al decidir y al llegar; dos toques y dos administradores; rechazo tardío y apartado; volver; sin variable, copias, base, llave, 0010 ni 986.

**Sin comprobar:** nada alojado.
