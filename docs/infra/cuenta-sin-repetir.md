# Lo que cada carga pide de la propia cuenta

Fecha: 2026-12-26. Quita preguntas repetidas a Supabase en cada carga con sesión. **Sin variables nuevas, sin SQL y sin D1 nueva:** no copia nada, solo deja de preguntar lo que la página ya sabe. Lo demás baja con las variables que ya existen (`SESSIONS_D1_READ`, `BAR_D1_READ`).

## 1. Antes y después

Consultas a Supabase por pregunta, contadas al correr las rutas reales con la revisión del segundo factor (`SESSION_COUNT=1 node --test tests/direct-chat/sesion-en-d1.test.mjs`):

| Pregunta | Todo apagado | Sesiones en D1 | Y la barra en D1 |
|---|---|---|---|
| Barra: rol y negocio | 6 → **4** | 3 → **1** | 2 → **0** |
| Permiso del canal al momento | 3 → 3 | 2 → **0** | 2 → **0** |
| Ficha y perfil propios completos | 6 → **4** | 4 → **3** | 4 → **3** |

Y se hacen menos veces (leído en el código, no medido en un navegador):

| Cuándo | Antes | Ahora |
|---|---|---|
| Barra, al cargar una página completa | si pasaron 5 minutos | nunca: el servidor la leyó para pintar esa misma página |
| Barra, al navegar | cada 5 minutos | igual |
| Foto propia, al cargar una página completa | siempre que el navegador confirma la sesión | no: es la que trae la página |
| Ficha y perfil, por adelantado | una vez por pestaña, también en una abierta al fondo | una vez, cuando la pestaña se mira |
| Al abrir Mi panel apenas cargó la página | otra vez las dos | usa la respuesta que venía en camino o que llegó hace menos de 5 segundos |
| Al volver a la pestaña con Mi panel abierto | las dos, dos veces | las dos, una vez |

Con todo encendido, una carga completa pasa de 8 consultas la primera vez en la pestaña, y 4 las siguientes, a **3 y 0**.

## 2. Reglas

- **La barra ya no recibe cédula ni teléfono.** Pide `/api/me/professional?campos=barra`: rol y resumen de la ficha.
- **El rol** sale de la misma pregunta que dice quién es: de D1 o, para el equipo y ante cualquier duda, de la base. No decide ningún permiso; solo muestra el enlace al panel.
- **Ficha y perfil completos** siempre confirman a la persona con Supabase, encendido o no. Nunca salen de D1. Desde el 2026-12-27, D1 puede decir que no cambiaron y entonces no se leen (`ficha-propia-d1.md`, apagado).
- **Lo que trajo la página** vale solo si el servidor leyó la foto y la ficha sin error, y solo en la primera pantalla del documento.
- **Una lectura que empezó antes de un cambio** no contesta a una que empieza después: solo se juntan las que salen en el mismo instante.
- **Si la pregunta junta falla,** cada parte se pide por su cuenta, como antes. Sirve también mientras conviven dos versiones del sitio.
- **El canal** acepta el "sí" de D1 con las reglas de `sesion-en-d1.md`. Una cuenta cerrada o bloqueada desde el sitio se ve al instante; una sesión cerrada por otro camino, en 1 minuto, 3 como máximo.

No se quitó la lectura por adelantado: sin ella, abrir Mi panel por primera vez mostraría un esqueleto que hoy no se ve.

## 3. Regresar

Revertir el commit; no se movió ningún dato. El permiso del canal vuelve a preguntar siempre con el interruptor de las sesiones (`scope` en `off`).

## 4. Pruebas

`sesion-en-d1.test.mjs` (cuentas de cada pregunta; otra cuenta, cerrada, bloqueada, segundo factor pendiente y equipo), `cuenta-sin-repetir.test.mjs` (lo que pide el navegador) y `barra-d1.test.mjs`.

**Sin comprobar:** navegadores, teléfonos y las aplicaciones. Se ajustaron cuatro pruebas de Playwright a la pregunta nueva y no se corrieron.
