# Las visitas: primero en D1, a Supabase en grupo

Fecha: 2026-12-27. **Apagado y nada aplicado.** SQL 924, D1 `0067`, variable `VISITS_D1_WRITE` (dentro de `D1_SWITCHES`) y dos interruptores en D1.

## 1. Por qué esta parte

Contado en el código, con todo lo de test encendido. Es lo único que crece con cada persona que mira el sitio sin sesión:

| Qué sigue llegando a Supabase | Cuándo | Consultas |
|---|---|---|
| **Visita a un negocio o un anuncio** | la primera del día de cada aparato en cada ficha | 1 escritura, y otra por cada tipo de contacto |
| **Visita o contacto con un profesional** | cada vez | 1 lectura (de quién es la ficha); con sesión, además el rol |
| Conversación abierta | por persona, cada hora | 15; espera a la mudanza de Mensajes |
| Comparador con precios o no | para todos | hasta 288 al día |
| Tareas programadas | siempre | 1 170 al día con `quiet` (967 con `hour`); es el piso mientras Supabase guarde algo |

No depende de las cuentas ni lleva datos de contacto. Las páginas, el buscador, las fotos y los mapas del sitio ya contestan desde D1 o la caché.

## 2. Cómo funciona

**Negocios y anuncios.** La visita entra en `visit_queue` (D1). El cron manda el grupo a Supabase cuando la más antigua lleva 10 minutos o ya hay 200. Mientras tanto solo pregunta a D1.

- **Supabase sigue decidiendo y sumando** (`visits_apply`): una por aparato, medida y día; solo lo público; nunca la del propio negocio. Son las reglas de la 580 y la 599.
- **No cuenta dos veces:** la llave de la fila es la visita misma, y Supabase guarda una, llegue por donde llegue.
- **No se pierde:** la fila sale cuando Supabase contestó. Si D1 no la recibe en 1,5 s, va directo a Supabase. Si Supabase no contesta, espera hasta 3 días.
- **Cuenta en su día,** aunque llegue después.
- **Los contadores en objetos** (`contadores-do.md`) la reciben después de Supabase, como hoy.

**Profesionales.** El evento ya espera en D1 (`eventos-en-grupo.md`). Lo que se quita es la pregunta de antes: las tablas de Supabase ya rechazan al llegar la actividad propia (246), la del equipo (241) y un perfil que no existe. Se pregunta como siempre si la sesión no la confirmó D1, o si es un evento que esas reglas no miran.

## 3. Datos y permisos

- En D1 esperan la dirección del negocio o el código del anuncio, la medida, el día, la huella del aparato (el HMAC que ya usan los contadores) y, con sesión, el identificador de la cuenta. Nada más.
- `visits_apply` es solo de la llave de servicio, con `search_path` fijo. No contesta nada a quien visita.
- La persona sale de la sesión, nunca del navegador.
- Al eliminar una cuenta se borra lo suyo que esperaba, antes y después.

## 4. Consultas a Supabase

Contadas en la prueba (`COUNT=1 node --test tests/direct-chat/visitas-en-grupo.test.mjs`), sin sesión:

| | Antes | Encendido |
|---|---|---|
| 30 visitas y 5 contactos en un negocio | 35 | **1** |
| 30 visitas a un profesional | 30 | **0** |

Al día, los grupos por tiempo son como mucho 144, sin importar cuántas visitas haya; con más de 200 en 10 minutos, uno más por cada 200. En D1 son 2 filas escritas por visita (entra y sale). Con `compare`, Supabase recibe lo mismo que hoy más los grupos.

## 5. Encender en test

1. Desplegar este código.
2. `0067` en D1 y 924 en Supabase. Nada cambia.
3. Agregar `VISITS_D1_WRITE=1` a `D1_SWITCHES` y desplegar. En uno o dos minutos, `select v from visit_state where k='ready'` es `1`. Todavía no cambia nada.
4. **Comparar.** Supabase cuenta como siempre y D1 solo revisa: `update visit_state set v='compare' where k='mode'`. Después de varias visitas y 10 minutos, `select k,v from visit_state`:

| Cuenta | Qué es | Qué se espera |
|---|---|---|
| `same` | las dos dicen lo mismo | casi todo |
| `other` | contó una y la otra no | 0; un negocio que se publica en ese rato puede dar alguna |
| `gone` | contó y ya no es público | muy pocas |

5. Encender: `update visit_state set v='on' where k='mode'`. `select count(*),min(at) from visit_queue` debe volver a cero al menos cada 10 minutos.
6. Profesionales, con `USAGE_EVENTS_D1_WRITE` ya funcionando: `update visit_state set v='on' where k='profiles'`. Una visita sin sesión aparece en `interaction_events` en uno o dos minutos; la de la propia ficha, no.

## 6. Regresar

- **De inmediato, sin desplegar:** el mismo `update` con `v='off'` en `mode` o en `profiles`. Lo nuevo va directo a Supabase y lo que esperaba sale en el minuto siguiente.
- **Con la variable:** en `0`, sin borrarla mientras quede algo en la cola.
- **Quitar todo:** `mode` en `off`, `visit_queue` vacía, la variable en `0` y desplegado; después `docs/infra/rollback/924_visits_in_groups.sql` y `d1_0067_visit_queue.sql`.

## 7. Qué cambia para quien mira

- "Estadísticas" del negocio y del anuncio van hasta unos 11 minutos atrás.
- Si en ese rato el negocio cambia de dirección o deja de ser público, esas visitas no se cuentan.

**Sin comprobar:** Supabase y D1 alojadas, cuántas visitas entran al día, el Worker compilado y su tamaño, y las pantallas en un navegador.
