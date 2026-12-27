# Contadores de visitas y clics en Durable Objects

Fecha: 2026-12-24. La opción recomendada de `contadores-propuesta.md`, para fichas y anuncios. **Apagado por defecto**: sin las variables de abajo todo cuenta solo en Supabase, con las mismas funciones. Nada está creado en Cloudflare.

## 1. Cómo funciona

| Pieza | Archivo |
|---|---|
| Objeto `ContadorDeFicha`, uno por ficha y uno por anuncio, en el Worker de límites (`contratacr-limites`) | `cloudflare-worker-limites.js`, `wrangler.limites.jsonc` (migración `v2`) |
| Contar y leer desde las rutas | `src/lib/counters/server.ts` |
| Traer el historial, comparar y borrar (cron de cada minuto del Worker principal) | `src/lib/counters/sync.ts` |
| Resumen diario y estado, en la base privada | `cloudflare/d1/datos/migrations/0012_visit_counters.sql` |
| Las funciones que cuentan contestan además cuál ficha o anuncio y el día | `supabase/migrations/821_visit_counter_ids.sql` |
| Enlace al desplegar | `scripts/cloudflare/counters-binding.mjs` |

- **Escribir:** primero Supabase, como siempre. Si la visita es de las que cuentan (ficha publicada, anuncio visible, no es del propio negocio), el servidor la manda al objeto, después de contestar. El objeto aplica su propia regla: una vez por aparato, medida y día. Guarda solo la huella (HMAC), tres días, y el total de cada día sin límite de tiempo, como la base.
- **Qué se cuenta:** visitas y clics de fichas, mensajes y cotizaciones enviados, y visitas de anuncios.
- **Resumen en D1:** el total de cada día, sin aparatos ni personas. Lo lee el panel.
- **Historial:** al día siguiente de encender, el cron trae los días ya cerrados desde Supabase (100 filas por minuto) y los pone tal cual. Hasta terminar, todo se lee de Supabase.
- **Comparación:** cada noche (2 a 5 a. m.) el día anterior, ficha por ficha y anuncio por anuncio. Lo distinto queda en `activity_diff` (30 días) y el objeto toma la cifra de Supabase.
- **Si el cron estuvo parado o se apagó más de 15 minutos:** se vuelve a traer el historial antes de leer otra vez.

## 2. Permisos

No decide quién ve qué. El dueño sigue pasando por `dir_owner_place_stats` y `dir_listing_owner_metrics`, que autorizan; solo después se cambian las cifras por las del objeto. El panel exige administración, como antes. El objeto no tiene dirección pública. Pruebas, también de "otra cuenta no puede": `tests/direct-chat/contadores-do.test.mjs`.

## 3. Cuenta o negocio eliminado

Igual que la base. Eliminar una cuenta no borra contadores (la ficha y el anuncio quedan, sin sus datos). Si la fila de una ficha o un anuncio desaparece de la base, sus contadores se borran del objeto y del resumen en la revisión nocturna.

## 4. Encender (primero test)

1. Publicar el código. Sin variables no cambia nada.
2. Aplicar la 821 (pasarla a `supabase/migrations`). **Va antes de la variable:** sin ella nada llega a los objetos, y el historial solo trae hasta el día en que se encendió.
3. D1: `0012` con las demás (`encender-d1-en-test.md`, paso 2) y la base `contratacr-datos-test` conectada (paso 4).
4. En el ambiente de GitHub, `COUNTERS_DO_WRITE=1` y desplegar. El paso de límites despliega `contratacr-limites-preview` (producción: `contratacr-limites`) y cada Worker debe decir `visit counters: … bound`. No enciende los límites de uso: esos siguen con `RATE_LIMIT_DO`.
5. Durante una semana, mirar:

```
npx wrangler d1 execute contratacr-datos-test --remote -c cloudflare/d1/datos/wrangler.jsonc --command "select k,v from activity_state; select * from activity_diff order by day desc limit 50"
```

`ready` debe ser 1 y `last_compare` debe decir `"differences":0`.

6. `COUNTERS_DO_READ=1` y desplegar. Revisar "Estadísticas" del negocio, las de anuncios y Analítica › Negocios.

## 5. Regresar

`COUNTERS_DO_READ=0` (o borrarla) y desplegar: se lee otra vez de Supabase, que está completo. `COUNTERS_DO_WRITE=0` deja además de escribir. La 821 se deshace con `docs/infra/rollback/821_visit_counter_ids.sql`, después de apagar.

## 6. Qué falta

- **Una escritura por visita:** listo y apagado, van en grupo (`visitas-en-grupo.md`).
- Quitar del todo la escritura en Supabase (paso 4 de la propuesta). Antes hay que pasar a TypeScript las reglas que hoy pone la base (publicada, visible, no es el propio negocio) y decidir cómo devolver totales desde el resumen.
- Con la lectura encendida, las estadísticas del dueño todavía preguntan a Supabase (autorización, reseñas, solicitudes y guardados).
- Mientras un día tenga más de 100 fichas y anuncios, cada corrida de la comparación vuelve a leer ese día entero de Supabase.
- Un vendedor con más de 100 anuncios sigue leyendo sus visitas de Supabase.
- El día en que se enciende, el objeto puede contar de nuevo a un aparato ya contado antes; la cifra de Supabase lo reemplaza al traer el historial.

**Sin comprobar:** el despliegue y la migración `v2` en Cloudflare, el cron con la D1 real, el consumo y las pantallas en un navegador.
