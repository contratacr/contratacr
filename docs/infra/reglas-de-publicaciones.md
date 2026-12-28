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
