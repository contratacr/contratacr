# Archivos retenidos, para mostrar fotos y documentos sin preguntar a Supabase

Fecha: 2026-12-26. Apagado: `HELD_FILES_D1_SYNC`, `HELD_FILES_D1_READ` y `scope`. SQL 915, D1 0054. Área `retenidos`. Nada aplicado en test ni en producción.

## 1. Por qué este paso

Se buscó en el código qué se sigue repitiendo en el uso normal con **todo** lo anterior encendido (`lo-que-queda-en-supabase.md`, "Lo que queda, por peso"). No es tráfico medido.

| Qué se repite | Consultas | Por qué sí o por qué no |
|---|---|---|
| Tareas programadas | 1 170 al día en total con `quiet` (967 con `hour`), sin importar las visitas | La pregunta del minuto no se puede quitar mientras algo nazca en Supabase |
| **Si el equipo retuvo una foto**, en una conversación abierta que tiene alguna | **30 por hora y persona** | **Este paso.** Es dos tercios de lo que pide esa pantalla |
| Volver a leer esa conversación | 15 por hora y persona | El objeto la suelta a los 10 minutos a propósito |
| Mandar un mensaje | 6 cada uno | Va con las cuentas y los avisos |
| Ficha y perfil propios | 3 por pestaña | Cuentas: llevan datos de contacto |
| Escrituras del directorio que faltan | cada vez que un dueño corrige algo (sin medir; no se repite solo) | Quitan dependencia, no carga |

La misma pregunta se hace al abrir cada foto o PDF de Mensajes y de Soporte, y al servir un currículum.

## 2. Antes y después

`COUNT=1 node --test tests/direct-chat/archivos-retenidos-d1.test.mjs`, con las rutas y el SQL reales en local:

| | Antes | Después |
|---|---|---|
| Una hora con una conversación con fotos abierta, solo esta pregunta | 30 | 0 |
| Esa hora completa, sin las copias ni el objeto de la conversación | 150 | 120 |
| Esa hora completa, con sesiones y objeto encendidos (suma de esta prueba y la de `mensajes-hilo-do`) | 45 | 15 |
| Abrir una foto de Mensajes desde R2 | 3 | 2 |
| Ver los adjuntos de un caso de Soporte | 1 más | 0 más |

Cada una pasa a ser una lectura corta de D1.

## 3. Qué se copia

`held_files`: solo el SHA-256 de "depósito/ruta" de cada archivo retenido ahora. Ni la ruta, ni el nombre, ni la persona, ni el motivo, ni el reporte. `held_file_stops`: el mismo SHA-256, unos minutos (sección 4).

## 4. Que un archivo retenido nunca se siga mostrando

1. D1 solo puede decir "**ninguno está retenido**". Si alguno lo está, o hay cualquier duda (copia incompleta, de más de 3 minutos, en pausa, D1 caída), se pregunta a Supabase como siempre. Si Supabase tampoco contesta, no se muestra nada, como hoy.
2. **Antes** de guardar la decisión, el panel deja una marca en D1 sobre ese archivo. Desde ahí decide Supabase, durante 10 minutos. Si D1 no la confirma, la decisión **no se guarda** y la pantalla lo dice.
3. Después se pone la copia al día. Si no se puede, el área queda en pausa y contesta Supabase.

| Dónde se retiene | Cuándo se deja de mostrar |
|---|---|
| Panel | de inmediato, como hoy |
| A mano en la base | 1 minuto; 3 como máximo. **Hoy es de inmediato** |

Una dirección firmada por Supabase que ya se entregó sigue valiendo hasta 1 hora, igual que hoy; con los archivos en R2 no hay direcciones firmadas.

## 5. Permisos

No cambian y no dependen de la copia: cada ruta revisa primero, en Supabase o en el objeto, quién puede ver la conversación o el caso. Probado apagado y encendido con el cliente, otro profesional, un encargado anterior, un administrador y sin sesión. Solo el equipo de moderación retiene o devuelve; otro intento no deja ni la marca.

## 6. Encender, en test

1. Desplegar este código. Sin variables no cambia nada.
2. SQL 915 (después de la 848) y D1 0054.
3. `HELD_FILES_D1_SYNC=1`, desplegar, esperar `complete`=1 y comparar: `node scripts/data-d1/compare.mjs --project=<ref de test> --areas=retenidos`, en `0 differences`.
4. `HELD_FILES_D1_READ=1` y desplegar. Sigue sin usarse.
5. En D1: `update copy_state set v='all' where area='retenidos' and k='scope'`.

No depende de otra área. Se nota más con `MENSAJES_DO_READ` y `FILES_R2_READ` encendidos.

**Regresar, al instante y sin desplegar:** el mismo `update` con `v='off'`. Del todo: `_READ` y `_SYNC` en `0`, desplegar y `docs/infra/rollback/915_held_file_copies.sql`.

## 7. Sin comprobar

Bases alojadas, D1 remota, el tiempo real de la lectura, navegadores, y el tráfico: cuántas conversaciones abiertas tienen fotos no se sabe. Con la copia encendida y D1 caída no se puede retener un archivo desde el panel; en la base, sí.
