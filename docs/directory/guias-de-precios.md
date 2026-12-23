# Guías de precios de servicios («¿Cuánto cuesta X en Costa Rica?»)

Estado: primera versión publicada en `/guias-de-precios` y `/guias-de-precios/[servicio]` (2026-12-23), con datos estáticos del repositorio. Solo en `test`. Producción no se toca.

Cómo se actualiza: se leen las páginas una por una, se anota cada precio en `~/contratacr-archivo/guias-precios/observaciones-servicios.json` y se corre `node scripts/directory/service-prices/build-price-guides.mjs`, que escribe `src/lib/price-guides/data.json` y `services.json`. La regla está en `guide-rules.mjs`: 5 fuentes independientes o más dan bajo (p25), típico (mediana) y alto (p75); de 2 a 4 se muestran los precios sueltos; con una no se publica. Un servicio nuevo necesita su pregunta y sus factores en `src/lib/price-guides/copy.ts`. Lo que sigue es el diseño original.
El comparador de supermercados quedó detenido. Su código sigue en `scripts/directory/prices/` y no se borra.
Este proyecto reutiliza sus reglas de cortesía (`prices/lib.mjs`).

## 1. Referencia: cómo lo hacen Yelp, Thumbtack, Angi y Houzz

Copiamos patrones, nunca textos.

| Sitio | Qué muestra | De dónde salen los datos | Cómo invita a contratar | SEO |
|---|---|---|---|---|
| Yelp `/costs/{servicio}/{ciudad}` | Tres cifras: bajo, típico y alto. No dice la unidad. Sí dice el tamaño de la muestra (número de cotizaciones). Pone mes y año en el título. | Cotizaciones pedidas en Yelp y una nota de metodología | «Pida cotizaciones» varias veces en la página, con campo de ubicación y datos de confianza (tiempo de respuesta) | H1 con pregunta. Muchos enlaces internos: otras ciudades, servicios relacionados, estado. Sin migas de pan ni FAQ. |
| Thumbtack `/p/{servicio}-prices[-{ciudad}]` | Rango nacional y precio por hora. Desglose por variante (tamaño, tipo de limpieza). Factores que cambian el precio. | Datos propios, presentados como estimaciones, con fecha de actualización | Formulario de cotización | H1 con pregunta y páginas por ciudad |
| Angi/HomeAdvisor `/cost/{categoría}/` | Rango típico, promedio y subguías. Año en el título. Nota de que las zonas urbanas cuestan más. | Proyectos de sus usuarios | Formulario | Árbol de categorías y subguías |
| Houzz `/cost/{id}-cost-to-{acción}` | Promedio nacional, calculadora interactiva, factores y costos adicionales | Base de costos con rango p20–p80 y supuestos explícitos. No muestra fecha (se ve viejo). | «Pida cotizaciones» bajo la calculadora, con los datos ya llenos | Subtítulos (H2) en forma de pregunta |

Patrón que adoptamos:

- H1 en forma de pregunta.
- Rango bajo, típico y alto, siempre con su unidad.
- Tamaño de la muestra y fecha.
- Metodología breve.
- Factores que cambian el precio.
- Llamado a la acción arriba, en medio y al final, con servicio y lugar ya llenos.
- Enlaces internos a otros lugares y servicios relacionados.
- Datos estructurados FAQPage y BreadcrumbList. Ninguno de los cuatro sitios los usa, así que es una ventaja fácil.

## 2. Fuentes de precios en Costa Rica (por prioridad)

Reglas para todas las fuentes:

- Solo información pública (visto bueno del abogado).
- Solo de 08:00 a 17:00, hora de Costa Rica.
- Una petición a la vez, con pausa entre peticiones.
- Ante cualquier bloqueo o verificación humana, la fuente se detiene y no se rodea.
- Sin cuentas, sin cookies y con agente propio `ContrataCR-precios`.
- MTSS y CFIA bloquean por nombre a los rastreadores de IA (ClaudeBot y otros), por eso se usa nuestro agente y un ritmo de persona.

### 1. Datos propios (la mejor fuente a futuro)

- Qué incluye:
  - Precios publicados en los perfiles (`professionals.pricing` y `hourly_rate`).
  - Cotizaciones (`quotes.total`, unidas a `projects.category_id`).
  - Propuestas.
  - Presupuestos de solicitudes (`projects.budget_min/max`).
- Cobertura: todos los servicios. Confiabilidad alta, porque son precios reales. Se actualiza en cada corrida.
- Siempre agregados y anónimos. Se publica solo con 5 o más aportantes distintos, y jamás un precio individual.
- **Hoy casi no hay datos**:
  - test tiene 295 perfiles, 0 con `hourly_rate` y 3 con `pricing`, los 3 «a convenir».
  - Las solicitudes, cotizaciones y propuestas no se leen con la llave pública, y está bien que sea así.
  - Su agregado se calcula en el servidor con la vista `service_price_own_aggregates` (migración 774).
- Para que esta fuente crezca:
  - Pedir el precio «desde» al crear el perfil y en la propuesta estructurada.
  - Pedir el presupuesto en «Publique una solicitud».

### 2. Tarifas oficiales y pisos legales

Se muestran aparte, como «Referencia oficial», y nunca dentro del rango típico.

- **MTSS, lista de salarios mínimos por ocupación** (piloto):
  - URL: `mtss.go.cr/temas-laborales/salarios/lista_salarios_minimos_{año}.pdf`. Lista 2026: Decreto 45303-MTSS, rige desde el 1 de enero de 2026.
  - Ocupaciones: albañil, electricista, fontanero, pintor, jardinero, cerrajero, mecánico, técnico de aire acondicionado, mantenimiento de cómputo y trabajo doméstico.
  - Es un piso legal por día o por mes de un asalariado, no el precio de un servicio.
  - Se actualiza una vez al año: el aumento se aprueba en octubre o noviembre y rige desde el 1 de enero. Ya está aprobado el de 2027 (+1,70 % general), pero la lista 2027 todavía da 404.
- **CFIA, aranceles de consultoría para edificaciones, peritaje y avalúos, y topografía**:
  - PDFs estables en `cfia.or.cr`.
  - Fijan honorarios mínimos como porcentaje del costo de obra (unidad `pct_obra`).
  - Base legal: Decreto 18636-MOPT, reformado por el 43709-MOPT-MEIC (2022), que tiene una impugnación pendiente. Hay que confirmar si los mínimos son obligatorios o solo de referencia antes de publicarlos.
  - Se actualiza pocas veces. Siguiente fuente a automatizar: se extrae una vez y se vigila si el PDF cambia (hash).
- **Colegio de Abogados, arancel de honorarios** (Decreto 41457-JP y su reforma):
  - Porcentajes y mínimos por trámite.
  - La Sala Primera confirmó en 2025 que los mínimos siguen vigentes.
  - Hay que confirmar el texto en SCIJ.
- **Otros colegios** (Médicos, Psicólogos, Contadores, Veterinarios, Dentistas): tienen tarifas mínimas, pero algunas fueron anuladas o ya no son obligatorias. Hay que revisar cada una antes de usarla.
- **ARESEP**: taxi, autobús, revisión técnica, agua y electricidad. Son tarifas reguladas que cambian varias veces al año y tienen datos abiertos (ya se usan para combustibles en `import-aresep-fuel.mjs`). Sirven para guías de transporte.
- **MEIC**: casi solo bienes. Para servicios no aporta.

### 3. Listas de precios en sitios de negocios y publicaciones públicas

- Ejemplos: lavacar, barberías, veterinarias, fumigación, mudanzas.
- Confiabilidad media: son precios «desde» y cambian sin aviso. Se revisan cada trimestre.
- Revisar el `robots.txt` y los términos de cada sitio.
- Solo páginas públicas y sin iniciar sesión.

### 4. Clasificados

- Encuentra24: su `robots.txt` permite la sección de servicios. Hay que revisar los términos antes de recolectar.
- Muchos anuncios no tienen precio o traen un precio simbólico (por ejemplo, ₡1), así que la confiabilidad es baja. Solo se usarían con filtros fuertes.
- Facebook Marketplace pide iniciar sesión: no se usa.

### 5. Noticias y prensa

- Fuentes: La Nación, El Financiero, CRHoy y Teletica.
- Sirven para el contexto (salarios mínimos, aumentos de tarifas). Casi no traen precios de mercado de oficios.
- Se citan a mano, como `evidence_url`, con confianza baja.

## 3. Plan MVP

### 3.1 Los 15 servicios

Las solicitudes no se pueden contar con la API pública. La lista combina dos señales:

- Los «Más pedidos» del selector de «Publique una solicitud» (`servicio-picker.tsx`).
- La cantidad de profesionales por categoría en test.

Lista:

1. electricidad
2. plomeria
3. limpieza
4. pintura
5. mecanica
6. jardineria
7. aire_acondicionado
8. construccion
9. remodelacion
10. cerrajeria
11. mudanzas
12. legal
13. contabilidad
14. fisioterapia
15. reparacion_computadoras

Hay que confirmarla con el conteo real de `projects` por categoría, con la llave de servicio, cuando se despache la migración.

### 3.2 Modelo de datos (migración 774, borrador)

- `service_price_observations`: tiene los campos `source`, `kind`, `service`, `variant`, `region`, `unit`, `low`, `high`, `typical`, `observed_on`, `valid_from`, `evidence_url`, `evidence_note`, `sample_size` y `confidence`.
  - `kind` puede ser `market`, `official_floor` u `official_tariff`.
  - `unit` puede ser `por_hora`, `por_dia`, `por_mes`, `por_visita`, `por_proyecto`, `por_m2`, `pct_obra` o `por_consulta`.
  - Clave única: (source, service, variant, region, unit, kind, observed_on).
  - RLS activo y sin políticas: la llave pública no la lee.
- `service_price_guides`, la vista pública:
  - Rango de mercado con p25 (bajo), mediana (típico) y p75 (alto) de los últimos 365 días.
  - **Solo aparece con 5 o más aportantes.**
  - Además, la referencia oficial vigente de cada variante, aparte.
- `service_price_own_aggregates`: agregado de presupuestos y cotizaciones propios. Solo la lee la llave de servicio y exige 5 o más aportantes.
- Límite conocido: la mediana de mercado pesa igual cada observación, no cada aportante. Cuando haya varias fuentes de mercado, conviene ponderar por `sample_size`.

### 3.3 Página (español, trato de usted, `docs/diseno/reglas.md`)

Rutas:

- `/costos/{servicio}`: nacional.
- `/costos/{servicio}/{provincia}`: solo cuando esa provincia tenga 5 o más aportantes.
- `/costos`: índice de guías.

Orden de la página:

1. Migas de pan (Costos › Servicio › Provincia).
2. H1 «¿Cuánto cuesta un electricista en Costa Rica?».
3. Bajo el H1, la línea «Actualizado en diciembre de 2026 · Basado en N precios».
4. Banda de precio con Bajo, Típico y Alto, en colones, cifras `tabular-nums` y la unidad siempre visible («por hora»). Sin degradados ni tarjeta dentro de tarjeta. Filas como «Mi panel».
5. Debajo, el botón principal «Publique una solicitud», con el servicio ya elegido (`?categoria=`), y el enlace «Vea profesionales de electricidad».
6. Bloque «Referencia oficial»: «Salario mínimo de un electricista (MTSS, Decreto 45303-MTSS): ₡13 991,86 por día». Con la nota: «Es el mínimo legal de un asalariado. El precio de un servicio incluye traslado, herramientas y cargas sociales».
7. «Qué cambia el precio»: urgencia, materiales, tamaño del trabajo, zona y horario.
8. Lista de profesionales de la categoría, con fotos reales.
9. «Cómo calculamos estos precios»: fuentes, mínimo de 5, sin precios individuales y fecha.
10. Preguntas frecuentes (FAQPage).
11. Enlaces: el mismo servicio en otras provincias y servicios relacionados.

Reglas de presentación:

- Si no hay rango publicable, no se inventa: se muestra solo la referencia oficial y «Aún reunimos precios de este servicio. Publique una solicitud y reciba propuestas con precio».
- Ningún texto se corta. Sin parpadeos: el servidor ya trae las cifras.

### 3.4 Frecuencia

| Fuente | Frecuencia |
|---|---|
| Datos propios | Diario (08:00–17:00), y la vista se calcula al leerla |
| MTSS | Mensual en diciembre y enero (cambio de año). El resto del año, trimestral. |
| CFIA y Colegios | Trimestral: se revisa si cambió el PDF (hash) |
| ARESEP | Semanal |
| Sitios de negocios y clasificados | Trimestral, por pilotos |

## 4. Recolector piloto

```
node scripts/directory/service-prices/collect-service-prices.mjs              # dry-run (red), escribe JSON
node scripts/directory/service-prices/collect-service-prices.mjs --fixtures   # sin red (fuera de horario, pruebas)
node scripts/directory/service-prices/collect-service-prices.mjs --write      # inserta en test (después de la 774)
node --test scripts/directory/service-prices.test.mjs
```

Funcionamiento:

- Fuentes: `mtss`, que lee el PDF con `pdfjs-dist` (ya era dependencia), y `perfiles`, que usa la llave pública y solo guarda agregados.
- Salida: `~/contratacr-archivo/guias-precios/observaciones-<fecha>-<hora>.json`.
- Variables: `NEXT_PUBLIC_SUPABASE_URL` y `NEXT_PUBLIC_SUPABASE_ANON_KEY` de test. `--write` además necesita `SUPABASE_SERVICE_ROLE_KEY`.
- Seguridad del parser del MTSS: cada monto se compara con la tabla de su código (TOC, TOE…). Si no coincide, la fila se omite y se informa, para que un cambio de diseño del PDF nunca pegue el salario del vecino.

Primera corrida (2026-12-16, 15:42 CR, dry-run):

- MTSS 2027: 404. MTSS 2026: 13 observaciones, 0 omitidas.
- Perfiles: 125 perfiles de los 15 servicios, 0 con precio, 0 agregados.
