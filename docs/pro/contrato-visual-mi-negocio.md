# Contrato visual de "Administrar mi negocio"

25 de diciembre de 2026. Rige para `/dashboard/pro` y todo lo que se abre adentro. La referencia es "Mi panel" (`/dashboard/profesional`) tal como está en producción: una sección de Mi negocio cumple cuando una persona no puede distinguirla, por su forma, de una sección de Mi panel.

Este documento es corto a propósito. Cada regla dice qué se mira y con qué componente se cumple. El candado (`scripts/ci/verify-contrato-mi-negocio.mjs`, `tests/ci/contrato-mi-negocio.test.mjs`) revisa las reglas marcadas con **[candado: regla]**; las demás se revisan en pantalla con las capturas de la auditoría.

Documentos hermanos: inventario y plan en `docs/pro/auditoria-mi-negocio-2026-12-25.md`.

## 1. Armazón: una sola casa

1. Toda pantalla de Mi negocio se dibuja dentro del armazón de Mi panel (`src/app/[locale]/dashboard/profesional/mi-panel.tsx`): su encabezado, su tarjeta y, en computadora, su menú lateral. Ninguna sección trae su propio `<main>`, su propio encabezado ni su propio menú.
2. No hay segundo armazón. `ProSpace` (`src/components/pro/pro-space.tsx`) y las páginas con ruta propia (`/dashboard/pro/asistente`, `/menu`, `/reservas-mesa`, `/lugar`, `/equipo`, `/inventario/*`, `/trabajo/<id>`) deben verse dentro del mismo armazón.
3. `/dashboard/pro` nunca redirige a `/dashboard/profesional`, y ningún enlace de Mi negocio apunta a `/dashboard/profesional?tab=pro_*`.

## 2. Encabezado

| Qué | Teléfono (390 px) | Computadora (1280 px) |
|---|---|---|
| Título | Centrado, una sola línea, 19 px extra negrita, `#162543`; si no cabe termina en "..." (única excepción a "textos nunca cortados") | El mismo texto a la izquierda del encabezado de la tarjeta |
| Volver | Flecha plana de 40 px a la izquierda. Sube exactamente un nivel: sección → grupo → Mi negocio → de donde vino | La misma flecha junto al título |
| Acciones | A lo sumo un control de 44 px a la derecha (`…` o `+`), en el hueco del encabezado | En el hueco derecho del encabezado de la tarjeta |

- Se usan las constantes de `src/components/layout/cabecera.ts`: `CABECERA_TITULO`, `CABECERA_BOTON`, `CABECERA_GLIFO`, `COLUMNAS_CABECERA`.
- El título lo pone el armazón (`panelProTitle` en `src/lib/pro/pro-menu.ts`). Una sección no repite su nombre con un `<h1>` ni con un `<h2>` grande. **[candado: encabezado-propio]**
- Una ventana (`Modal`) lleva su título centrado junto a la flecha (teléfono) o la X (computadora); lo hace `Modal`, no la sección.
- "←" nunca rebota: un toque cambia la dirección una vez y 1,5 s después sigue ahí.

## 3. Cuerpo de una sección de lista

Orden fijo, de arriba hacia abajo:

1. **Acción principal**: una sola por pantalla. `Button` con `size="crear"` (44 px, píldora, azul `#009FD9`), ancho completo en teléfono y a la derecha en computadora, dentro de `SectionHeadline` (`src/components/dashboard/section-headline.tsx`). Las demás acciones van en el menú `…` del encabezado. La acción, el filtro y el buscador se arman con `BarraDeLista` (`src/components/ui/barra-de-lista.tsx`), que los pone en este orden.
2. **Filtros**: `StatusFilterTabs` (`src/components/dashboard/status-filter-tabs.tsx`). Etapas con 5 elementos o menos no muestran pestañas (`sinFiltros`). No se arman pestañas con botones sueltos. **[candado: filtro-propio]** Qué control va según el caso: vista = pestañas con línea (`vistas`); estado de 2 o 3 = segmentado, de 4 o más = chips; período o informe = lista desplegable; dos o más criterios = el botón de filtros de abajo.
3. **Buscador**: solo si la lista puede pasar de una pantalla. `Input` con lupa a la izquierda.
4. **Lista**: filas planas separadas por una línea (regla de contenedores, 2026-12-31). Sin recuadro alrededor de la lista ni del estado vacío en teléfono.

Con dos o más criterios, `ProPhoneFilters` (`src/components/pro/pro-phone-filters.tsx`): buscador, botón cuadrado con el número y hoja inferior con «Limpiar» y «Ver resultados», en todos los anchos. Las acciones que abren una ventana van fuera de la hoja.

### Filas

- **Fila de navegación** (abre una pantalla): `TOOLS_ROW` de `src/lib/pro/tools-catalog.ts`: alto mínimo 60 px, plana (dentro de Mi negocio las reglas «Todo plano» de `globals.css` le quitan el borde), ícono de línea a la izquierda (`rowIconTono("hielo")`), nombre 15 px seminegrita, flecha clara `#b6c4d4` a la derecha.
- **Fila de registro** (un cliente, una cotización, una factura): fila plana, alto mínimo 72 px: ícono o miniatura, nombre en negrita y una o dos líneas grises debajo, a la derecha el dato que importa (monto, fecha o estado) y la flecha. Toda la fila se toca y abre el detalle. Si hay acciones secundarias, un solo `…` (`MenuFicha` o `CardActionsMenu`), nunca lápiz + `…` + flecha a la vez. Componente: `FilaDeRegistro` en `src/components/ui/fila-de-registro.tsx` (la fila de Cotizaciones de Mi panel hecha componente). Dentro de Mi negocio, `ProRecordCard` (`src/components/pro/record-card.tsx`) dibuja esa misma fila con un solo `…` (Editar va primero) para clientes, productos, citas, borradores de factura, gastos y pagos.
- No se usan tablas en teléfono; en computadora solo para reportes con columnas numéricas. **[candado: tabla]** La pieza es `TablaDeReporte` (`src/components/ui/tabla-de-reporte.tsx`): en teléfono `ProStackTables` muestra cada fila como un bloque.
- No se usan `<details>` nativos: lo que se despliega es una fila que abre su pantalla o `ExpandToggle`. **[candado: plegable-nativo]**

## 4. Tarjetas, espaciado, letra y color

- Tarjeta (solo para resultados con foto o botones propios, la cifra principal, un aviso, menús, hojas y ventanas): `rounded-2xl`, borde `#e5e7eb`, fondo blanco, relleno de 16 px. La tarjeta de la sección en computadora es `rounded-[22px]` con ancho máximo de 54 rem; adentro no se anida otra tarjeta con sombra.
- Márgenes: 16 px a los lados en teléfono, 24 px en computadora; filas separadas por una línea, 16 a 20 px entre bloques.
- Letra: títulos de bloque 17 px extra negrita; nombre de fila 15 px; texto 14 px; apoyo 13 px; mínimo 12 px, y 11 px solo en pastillas de estado. **[candado: letra-diminuta]**
- Colores: texto `#162543`, apoyo `#52627a` o `#68778d`, bordes `#e5e7eb` y `#d7e1ea`, acción `#009FD9` (hover `#0089bb`), enlaces `#0083b0`, error en rojo de `AvisoDeError`.
- Ningún texto se corta: se envuelve (`break-words`, `min-w-0`). Sin `truncate`, `line-clamp` ni `text-ellipsis`, salvo el título del encabezado. **[candado: texto-cortado]**

## 5. Botones

- Siempre `Button` (`src/components/ui/button.tsx`). Variantes: `default` (la acción principal), `secondary` (la otra opción), `ghost` (terciaria), `destructive` (borrar). `outline` no se usa en Mi negocio: hoy convive con `secondary` y dibuja dos bordes distintos para lo mismo.
- Dos botones juntos = una fila, mismo ancho cada uno (`grid grid-cols-2 gap-2`), el principal a la derecha.
- En formularios y ventanas los botones van al pie con `AccionesAlPie` (`src/components/ui/acciones-al-pie.tsx`).
- En una decisión (confirmar, descartar) se usa `VentanaDeDecision` con `BOTON_DECISION_*`, o `useAppDialog`. Nunca `window.confirm`. **[candado: dialogo-del-navegador]**
- No se escribe un `<button>` con clases de botón a mano. **[candado: boton-propio]**

## 6. Formularios

- Campos: `Input` (`src/components/ui/input.tsx`), `SelectMenu` (`src/components/ui/select-menu.tsx`), `PriceInput`, `PhoneInput`, `CedulaInput`, `FutureDatePicker`, `FilaInterruptor` o `ToggleSwitch` para sí/no. No se escribe `<input>`, `<textarea>` ni `<select>` con una clase declarada en el archivo. **[candado: campo-propio, clase-de-campo-propia, select-nativo]** Varios renglones: `Textarea` (`src/components/ui/textarea.tsx`).
- Etiquetas: `EtiquetaObligatoria` y `EtiquetaOpcional`; errores con `AvisoDeError` (`src/components/ui/etiqueta-campo.tsx`).
- Un formulario de más de seis campos va por pasos con `ProgresoDePasos`, `GrupoDePaso` y `ResumenDePasos` (`src/components/ui/formulario-por-pasos.tsx`). Lo imprescindible primero; lo opcional, en un paso aparte.
- Al guardar con éxito: `PantallaDeExito` o volver a la lista con la fila nueva arriba. Borradores con `AvisoDeBorrador`.

## 7. Ventanas

- Siempre `Modal` (`src/components/ui/modal.tsx`): hoja en teléfono (`mobilePresentation="sheet"`) para elegir o confirmar, pantalla completa (`"fullscreen"`) para un formulario. No se arma una ventana con `fixed inset-0` ni `role="dialog"` a mano. **[candado: ventana-propia]**

## 8. Carga, vacío y error

- Carga: `PanelListSkeleton` con la forma de la sección (`withSearch`, `withTabs`, `rows`, `compacto`) o `Skeleton`. Una sola vez por sesión; nunca contenido → esqueleto → contenido. Sin "Cargando..." ni ruedas. **[candado: carga-con-texto]** La forma del esqueleto mientras llega el código la da `proSectionLoadingShape` (`src/components/pro/pro-section-loading.tsx`) y debe ser la misma que dibuja la sección.
- Vacío de la sección: `PanelEmptyState` (círculo de ícono, título, una línea, una acción ancha). Vacío de un filtro: `PanelFilterEmpty`. Nunca un párrafo gris suelto, y nunca antes de que lleguen los datos. **[candado: vacio-propio]**
- Error: aviso con `role="alert"` y un botón `secondary` "Reintentar". Un error no se muestra como vacío.

## 9. Textos

- Español de "usted". "Negocio", no "empresa". **[candado: empresa]** Comillas rectas, no « ». **[candado: comillas-angulares]** Sin jerga. Además: `node scripts/ci/verify-vocabulario.mjs` y `node scripts/verify-display-quotes.mjs`.
- Los nombres visibles no dicen "Pro" ni "ContrataCR Pro": la entrada se llama "Administrar mi negocio" y adentro "Mi negocio".

## 10. Cómo se verifica

1. `node scripts/ci/verify-contrato-mi-negocio.mjs` lista los incumplimientos por regla y por sección. Hoy es informe. Cada tanda del plan deja en cero las secciones que toca y las agrega a `SECCIONES_CERRADAS` en `tests/ci/contrato-mi-negocio.test.mjs`; desde ese momento la prueba falla si vuelven a incumplir.
2. Capturas a 390×844 y 1280×800 de la sección junto a su par de Mi panel (ver el índice de la auditoría). Se comparan encabezado, primera fila, botón principal, vacío y esqueleto.
3. En teléfono: "←" un toque, un nivel, sin rebote.
