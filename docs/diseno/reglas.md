# Reglas de diseño y movimiento de ContrataCR

Fecha: 2026-12-16 (segunda versión: rediseño de movimiento, con las reglas del dueño y lo revisado de Emil Kowalski e Impeccable). Este documento manda sobre `contratacr-design-guide.md` en tipografía, radios, sombras y movimiento.
Cada regla se puede revisar en el código o en pantalla. Si algo no cumple, se corrige o se anota como pendiente.

Inspiración (solo páginas públicas, sin instalar nada de terceros):
- Emil Kowalski: [Great animations](https://emilkowal.ski/ui/great-animations) y [7 practical animation tips](https://emilkowal.ski/ui/7-practical-animation-tips).
- Impeccable (Paul Bakaus): [README público](https://github.com/pbakaus/impeccable), sobre reglas contra el aspecto «genérico de IA».
- Taste Skill (Leonxlnx): [README público](https://github.com/Leonxlnx/taste-skill), tomado como inspiración general y no como lista literal.
- eatsycr.com: las curvas, las sombras en capas y la respuesta al tocar que ya adoptamos.

## 1. Principios

1. Lo primero es el contenido. La pantalla se pinta completa al abrir: sin parpadeo, sin saltos y sin ocultar lo que ya está.
2. El movimiento explica algo, como de dónde viene una hoja o qué se tocó. Si no explica nada, se quita.
3. Lo que se usa muchas veces al día (Pro, teclado, filas de listas) se anima poco o nada.
4. Una sola forma de hacer cada cosa: los mismos tokens y las mismas primitivas (`Button`, `Input`, `Select`, `Modal`, `HojaArrastrable`).
5. El sitio no debe verse genérico: nada de degradados morado-azul, brillos oscuros, tarjetas dentro de tarjetas ni rebotes.
6. Fluido en un iPhone de verdad, en computadora y en teléfono, siempre. Menos de 40 capas compuestas en la portada del teléfono.
7. Cada página tiene SU combinación de efectos: no se repite el mismo efecto en todas partes.
8. Los tiempos de respuesta no pueden empeorar (línea base medida antes de cada ronda) y no se agregan dependencias.

## 2. Tipografía

Inter se queda: es decisión de marca. Impeccable la marca como «genérica», pero aquí lo que diferencia es la jerarquía.
La escala sale del uso real (px · uso):

| Tamaño | Uso | Peso |
|---|---|---|
| 11 | contadores, insignias, sello | 600–700 |
| 12–13 | metadatos, ayudas, etiquetas de filtro | 500–600 |
| 15 | cuerpo de filas y tarjetas (el normal del teléfono) | 500 |
| 17 | título de fila o de tarjeta | 700–800 |
| 19 | título de cabecera de pantalla (`CABECERA_TITULO`) | 800 |
| 22–28 | título de sección o de página | 800 |

- `h1` usa tracking −0.025em y `h2` −0.02em. Los `h1`–`h3` llevan `text-wrap: balance` y los `p` llevan `pretty` (ya está en globals).
- No se usa nada por debajo de 11 px, salvo las etiquetas en mayúsculas de 10 px.
- Los precios y las cifras llevan `tabular-nums`. No se saltan niveles de encabezado.
- La letra de respaldo lleva `size-adjust`: `next/font/local` (layout raíz) genera la Arial ajustada por defecto (`adjustFontFallback`), así no hay salto cuando llega Inter. No se desactiva.

## 3. Espaciado

- La escala va en pasos de 4 px: 4 · 8 · 12 · 16 · 20 · 24 · 32 · 48.
- El borde de la pantalla en el teléfono es de 16 px (`px-4`). Dentro de una tarjeta, 16 px. Entre tarjetas, 12–16 px.
- Los grupos que van juntos (etiqueta y campo, fila de chips) se separan 6–8 px. Para separar se usa espacio o una línea suave (`--ccr-linea-suave`), no otra caja.
- Nunca hay desplazamiento horizontal de la página. Los carriles con desplazamiento son la única excepción a propósito.

## 4. Radios

Son los valores reales, porque `@theme` los redefine:

| Clase | px | Uso |
|---|---|---|
| `rounded-lg` | 12 | chips cuadrados, opciones de filtro, miniaturas |
| `rounded-xl` | 16 | campos, botones de cabecera, filas con caja |
| `rounded-2xl` / `rounded-3xl` | 24 | tarjetas, ventanas, hojas, bloques destacados |
| `rounded-[28px]` | 28 | tarjetas grandes de portada (tope) |
| `rounded-full` | — | botones de acción, píldoras, avatares |

Una tarjeta interna lleva un radio menor que la que la contiene (24 → 16).

## 5. Sombras

- Se usan sombras en capas, de tono azul marino (`rgb(22 37 67 / α)`) y con α ≤ 0.22. Nunca negro puro ni una sola sombra oscura.
- `shadow-sm` … `shadow-2xl` ya están redefinidas en `@theme` con esas capas. Se usa la clase y no un `shadow-[…]` nuevo.
- `--ccr-sombra-tarjeta` es la tarjeta en reposo y `--ccr-sombra-alzada` es la tarjeta al pasar el ratón.
- Usos: tarjeta en reposo `shadow-sm`; elemento que flota (menú, botón flotante) `shadow-lg`; ventana o hoja `shadow-2xl`.
- La estructura la dan los bordes. Solo flota lo que es un elemento aparte y se puede tocar.

## 6. Color

- La marca es `#009FD9`, que se usa para acciones, enlaces, foco y selección. Su hover es `#0089bb` y su tinte `#EBF5FB`.
- El texto fuerte es `#162543` y el secundario `#52627a`/`#68778d`. Nunca texto gris sobre fondo de color.
- El naranja `#ff7c0a` se usa poco y solo como acento. El verde `#25D366` es solo para WhatsApp.
- Los estados usan verde, ámbar y rojo en tinte claro con texto oscuro. El contraste mínimo es AA (4.5:1 para texto normal).
- Controles, íconos que se tocan y bordes de campos: contraste de al menos 3:1 contra su fondo (WCAG 1.4.11).
- Un estado nunca se comunica solo con color: va con texto, ícono o forma (error = borde rojo + mensaje; activo = color + subrayado o peso).
- Selección de texto, cursor de escritura y subrayados llevan la marca: `::selection` celeste `#cdeefb` con texto `#162543`,
  `caret-color: #009FD9` y `text-underline-offset: .2em` (globals.css).

## 7. Movimiento: curvas

Una sola familia de curvas, sin rebote:

| Token (utilidad) | Curva | Para qué |
|---|---|---|
| `--ease-ccr` / `ease-ccr` (también `ease-out` y `transition` por defecto) | `cubic-bezier(.23,1,.32,1)` | todo: entradas, salidas, hojas, menús, colores, tocar |
| `ease-hoja`, `ease-rebote`, `ease-salida` | la misma `ease-ccr` | solo alias para no romper utilidades viejas; no se usan en código nuevo |
| `linear` | — | solo barras de progreso y lo que avanza con el desplazamiento |
| `ease-in-out` | — | solo bucles que respiran (esqueleto, marca de carga, deriva de la nieve) |

En CSS se escribe `var(--ease-ccr)`; en JS, la cadena `"cubic-bezier(.23,1,.32,1)"`.
Prohibido: curvas con rebote o elásticas (cualquier valor mayor que 1 en la segunda o cuarta cifra, p. ej. `(.34,1.56,.64,1)`),
`ease-in` en entradas, resortes que no se puedan interrumpir y curvas nuevas fuera de esta tabla.

## 8. Movimiento: duraciones

Todo entre 150 y 700 ms (la respuesta al tocar, de 80 a 150 ms, es la única excepción hacia abajo).

| Interacción | Duración |
|---|---|
| Respuesta al tocar (hundirse, color) | 80–150 ms |
| Hover, foco, cambio de color, aparecer una sombra | 150–200 ms |
| Menú, desplegable, tooltip, píldora deslizante | 150–220 ms |
| Cambio de pantalla (View Transition) | 200 ms; morph de foto/avatar 340 ms |
| Hoja o panel que entra | 280–400 ms |
| Cualquier salida | ≈ 60 % de la entrada, máx. 240 ms |
| Pantallas de trabajo de Pro (Mi negocio) | ≤ 250 ms: cambio de pantalla, respuesta, listas; sin cascadas |

- **Tiempos asimétricos.** Lo que responde a la persona entra rápido y vuelve más despacio: hundirse 120 ms y volver
  200 ms; una hoja sale en 220 ms y vuelve a su sitio en 300 ms; un menú se cierra antes de lo que tardó en abrirse.
- Nada de interfaz pasa de 400 ms. Las excepciones son decorativas y no bloquean: la portada, la nieve y la barra del héroe (hasta 700 ms).
- Una cascada (stagger) va de 20 a 60 ms por elemento, con un máximo de 8 elementos.

## 9. Qué se anima y qué no

- Solo se animan `transform`/`translate`/`scale` y `opacity`. Los cambios de color (fondo, borde, texto) de un estado pueden ir con transición corta.
- **Nunca se anima `box-shadow`** ni `filter`: la sombra va en una capa aparte (`::after` con la sombra fija) y solo cambia su opacidad.
  Ejemplos: `.ccr-toque-tarjeta::after` y `.ccr-tarjeta-rol::after`.
- Nunca se animan `width`, `height`, `max-height`, `top`/`left`, `padding`, `margin` ni `grid-template-*`. Lo que se expande se
  traslada (C29), las barras de progreso usan `scaleX` o `translateX` dentro de su riel. Excepción vieja: los puntos de carrusel de 6 px.
- Nunca se usa `transition-all`. Se usa `transition` (la lista por defecto de Tailwind, sin medidas) o una lista explícita.
- Una entrada empieza en `scale(.92–.97)` y nunca en `scale(0)`. Los menús se abren desde el botón que los abrió (`transform-origin`).
- No se anima: lo que se ve al abrir la pantalla, las acciones de teclado repetidas, escribir, cambiar de pestaña en Pro ni el contenido que llega por datos.
- El contenido es visible por defecto: una animación de entrada nunca deja algo invisible si el JS no corre.
- Aparecer al bajar (`view()`) se usa solo debajo de la primera pantalla y sin relleno (`fill none`).
- Entre pantallas se usan View Transitions nativas. Sin soporte, se navega sin animación.
- **Nada se mueve DENTRO de una foto**: ni zoom, ni paralaje, ni efecto al pasar el ratón sobre los píxeles. Mover el marco de la foto sí se permite.
- `will-change` solo mientras la animación corre (ponerlo al empezar y quitarlo al terminar). Nunca fijo en una hoja de estilos
  para algo que casi siempre está quieto (los menús de 2026-12-16 ya no lo llevan).
- Los bucles (nieve, rotación del héroe) se detienen fuera de la vista (IntersectionObserver) y con la pestaña oculta.

### 9.1 Hover

- Solo con ratón de verdad: `@media (hover: hover) and (pointer: fine)`. En globals.css la variante `hover:` de Tailwind ya está
  redefinida así (también `group-hover:`), y todo `:hover` escrito a mano va dentro de esa misma consulta. En pantallas táctiles la respuesta es `:active`.
- **Se mueve el hijo, no el que recibe el ratón.** Un elemento que se mueve a sí mismo se escapa del puntero cerca del borde y
  parpadea. El contenedor queda quieto y un hijo lleva el movimiento (`.tarjeta:hover .tarjeta-cuerpo { translate: 0 -4px }`).
  La sombra que acompaña es una capa que cambia de opacidad (C10). Pendiente: `.ccr-toque` (1 px) y `.ccr-tarjeta-rol` (3 px) todavía se mueven a sí mismos.
- Una vista previa opcional espera a que el puntero se asiente: `transition-delay` solo en el estado `:hover`, así salir no se retrasa.

### 9.2 Cabeceras sin sombra (regla del dueño)

Ni el navbar ni las cabeceras pegadas ni las franjas de abajo llevan sombra, nunca, tampoco al desplazar: se separan con
su línea fina. La propuesta B10 (sombra al bajar 8 px) se descartó el 2026-12-16. Lo protege `tests/e2e/sombras-al-desplazar.spec.ts`.

## 10. Menos movimiento (`prefers-reduced-motion`)

- Todo queda quieto, pero **la respuesta de estado se mantiene**: cambios de color, bordes, aparecer o desaparecer sin recorrido.
- Toda animación nueva lleva su guarda: se quita el desplazamiento y queda a lo sumo un fundido corto. También se puede usar `motion-safe:`.
- Prohibido el «apagón» global (`* { animation-duration: .01ms !important }`): borra también la respuesta de estado.
- Se apagan las View Transitions, el movimiento de `.ccr-toque` (el color sigue), el `view()` y la rotación del héroe.
- Los indicadores de carga siguen visibles pero quietos (la barra queda fija). `animate-spin` puede seguir girando.
- La nieve navideña no se muestra (2026-12-16: deja de ser excepción).

## 11. Tocar y foco

- El área de toque mínima es de 44 × 44 px. Si el botón se ve más chico (`Button` sm o icon, botones de cabecera, la X de las ventanas), `.ccr-boton-tactil` agranda la zona tocable sin cambiar el dibujo.
- Al tocar, `.ccr-toque` hunde el elemento a `scale(.97)`, o `.985` en tarjetas de computadora. Con ratón, la tarjeta solo cambia de sombra.
- El foco con teclado (`:focus-visible`) siempre se ve: anillo azul de 2 px con separación de 2 px. Los campos usan su propio `ring-2`.
- Nunca se pone `outline-none` sin un reemplazo visible.
- Entre dos objetivos tocables hay al menos 8 px. Los toques son instantáneos: no se espera a la animación para responder.

### 11.1 Gestos (`HojaArrastrable`, `src/lib/ui/hoja-arrastrable.tsx`)

- El arrastre empieza solo en la franja de arriba (agarre y cabecera), nunca en el cuerpo que se desplaza ni sobre un botón o campo.
- **Captura del puntero** (`setPointerCapture`): el dedo sigue mandando aunque salga de la hoja.
- **Cierre por velocidad**: se cierra si la velocidad media del gesto pasa de **0.11 px/ms** (y bajó más de 24 px), o si bajó más de un cuarto de su alto.
- **Resistencia en el borde**: hacia arriba se mueve poco y cada vez menos (curva logarítmica, tope 24 px). Nunca se corta en seco.
- **`touch-action`**: la franja que se arrastra no deja que el navegador convierta el gesto en scroll (`touch-action: none` en el
  agarre y un `touchmove` no pasivo que cancela el desplazamiento mientras dura el gesto).
- **Limpieza**: `pointercancel` y `lostpointercapture` devuelven la hoja a su sitio y quitan todos los oyentes y temporizadores.
- `will-change: transform` solo mientras se arrastra; al soltar no queda `transform` en línea.
- Tiempos asimétricos: salir 220 ms, volver a su sitio 300 ms, ambos con `ease-ccr`.

## 12. Carga y estados vacíos

- El primer pintado es inmediato. El HTML del servidor ya trae lo visible y no hay un parpadeo de esqueleto → contenido → esqueleto.
- El esqueleto tiene la forma del contenido real (como prod) y aparece una sola vez. Si la respuesta llega antes de 200–350 ms, no se muestra nada.
- La barra superior de carga solo aparece si el cambio tarda más de 350 ms.
- El estado vacío lleva un ícono, una frase que explica, una acción principal y nada más. No se muestran ilustraciones genéricas.
- Los errores dicen qué pasó y qué hacer, con un botón para reintentar.

### 12.1 Carga una vez por sesión, sin parpadeos (regla del dueño, 2026-12-16)

- Lo que comparte toda la app (globos de mensajes y avisos, foto, nombre y rol, filas de Mi panel, guardados, catálogo de servicios, opciones de filtros, sesión en la cabecera, acceso a Pro) se carga **una vez por sesión**. Cambiar de pantalla no lo vuelve a pedir ni lo vuelve a pintar.
- El primer pintado ya es correcto: lo que el servidor sabe (por ejemplo, el globo de Mensajes) viene con la página. Nada aparece en 0 y salta a 1, ni pasa de «…» al nombre.
- Mecanismo único: `useDatoDeSesion` (`src/lib/use-dato-de-sesion.ts`), sobre el caché de `src/lib/dashboard-prefetch-cache.ts` con claves `sesion:…` (memoria + almacenamiento de la pestaña, con el id de la cuenta en la clave). Se borra al cerrar sesión y si entra otra cuenta.
- Se revalida en segundo plano solo cuando hace falta: pasado su plazo (45 s los globos, minutos lo demás) al montar o al volver a la pestaña, o con un aviso de tiempo real. El valor se cambia en silencio y solo si cambió de verdad. Un mensaje nuevo sigue moviendo el contador al instante.
- El esqueleto es solo para la primera carga. Volver a una pantalla ya vista la pinta al instante (las precargas van por `src/lib/precargar-una-vez.ts`, para no cambiar una pantalla ya cargada por una a medias).
- Nada salta de sitio: fotos con medidas, sin montar de nuevo con una `key` que cambia y sin pintar solo en el navegador lo que el servidor ya sabe.

## 13. Fotos e íconos

- Solo se usan fotos reales del negocio o de la persona, incluidas las de Google Maps o redes con crédito. Nunca de banco presentadas como propias ni generadas.
- Cada sección o categoría tiene una foto y un ícono mejorado, siempre los mismos en todo el sitio.
- No se pone un ícono decorativo encima de cada título (anti-patrón de Impeccable): el ícono es por sección, no por encabezado.

### 13.1 Dos tonos del ícono mejorado (regla del dueño, 2026-12-16)

- El ícono mejorado es UNA pieza: `IconoMejorado` (`src/components/ui/icono-mejorado.tsx`), glifo a línea azul marino `#162543` (trazo 1.8) sobre una caja redondeada con degradado. `IconBadge`, `IconCircle`, `SectionIcon`, `CategoryIcon`, `rowIcon()` y `BrandIconBadge` (tono marca) son envoltorios de ella. Para una clase suelta: `claseTono(tono)` o `rowIconTono(tono)`.
- Dos tonos, los de «¿Cómo quiere empezar?», definidos una sola vez en `globals.css` (`--ccr-tono-cielo`, `--ccr-tono-hielo`):
  - `cielo` (vivo, «Ofrezco servicios»): acciones principales, crear u ofrecer (publicar una solicitud, cotizar, Mi negocio, ofrecer servicios) y estados de éxito.
  - `hielo` (pálido, «Busco servicios»): explorar, información y ajustes (buscar, ayuda, avisos, cuenta), estados vacíos y todo lo que no esté en el mapa.
- El tono va por significado y es estable: la misma sección, categoría o fila lleva el mismo tono en portada, `/servicios`, menús y Mi panel, igual que su foto y su ícono. Lo decide `src/lib/iconos-tonos.ts` (mapa fijo por id), nunca la pantalla.
- En grupos de pares (grupos de servicios, secciones de lugares, grupos de Herramientas) el mapa alterna en el orden en que se muestran, para que no queden dos vecinos iguales donde se pueda. Un ítem nuevo se agrega al mapa en su lugar del orden.
- **Menús y Mi panel alternan por posición visible (dueño, 2026-12-21).** En el menú del teléfono, el menú de la cuenta, el menú «Explorar», «Yo» y las filas de Mi panel el tono NO sale del mapa por id: sale de la posición entre las filas que esa persona ve, par `cielo`, impar `hielo` (cielo, hielo, cielo…). Así «Mi negocio» y «Panel admin», que solo ve un admin, no dejan dos vecinos iguales ni para una persona común ni para un admin. La cuenta empieza en cielo en cada bloque con título o separación propia (secciones de «Yo», el bloque de herramientas gratis de «Explorar») y sigue cuando no hay corte visible (los bloques de Mi panel; «Salir» del menú de la cuenta, última fila del mismo menú). Solo cuentan las filas con ícono mejorado: la foto de perfil, los submenús sin ícono y la tarjeta «Ofrecer mis servicios» no gastan tono. Lo calcula `src/lib/tonos-de-menu.ts` (`tonoAlterno`, `tonosVisibles` y las filas de cada menú con sus condiciones); `tests/iconos/tonos-de-menu.test.mjs` prueba todas las combinaciones, admin incluido. Una fila nueva de menú se agrega a esa lista con su condición, nunca con un tono fijo.
- Las cuadrículas de categorías y de secciones siguen con el mapa fijo de `iconos-tonos.ts`.
- Contraste del trazo `#162543`: 8.85:1 sobre el tramo más oscuro de cielo (`#7fd0f2`) y 11.9:1 sobre el de hielo (`#cbe8f6`). El glifo nunca va en celeste sobre la caja.
- Barra de abajo de la app: la pestaña activa lleva detrás la pastilla con el degradado hielo (`.ccr-barra-pildora`) y el ícono en azul marino; el «+» sigue en su círculo azul pleno. Al tocar, el ícono baja a `scale(.95)` en ~120 ms; el hover solo existe con `(hover: hover) and (pointer: fine)`. Nada cambia de tamaño (celdas de 44 px, globos en su lugar).
- No llevan estos tonos: la fila activa (azul pleno con glifo blanco), los estados de aviso (éxito verde, ámbar, rojo de `BrandIconBadge`), las fotos (`.ccr-caja-imagen`) ni las marcas ajenas.

## 14. Textos

- Siempre se trata de «usted» («Cuéntenos», «Guarde»). En el CV y la carta, el texto va en primera persona.
- Se dice «negocio», nunca «empresa».
- El tono es profesional y claro, sin jerga. Los botones dicen la acción («Guardar cambios», no «OK»).
- Nunca se corta un texto: nada de `truncate`, `line-clamp` ni «…» en lo que la persona necesita leer. Se ajusta en varias líneas.

## 15. Patrones prohibidos

- `backdrop-filter` (vidrio esmerilado, `backdrop-blur-*`) y `mix-blend-mode`: lentos en el iPhone. Se usa blanco sólido o un velo opaco.
- `clip-path` grande ligado al desplazamiento en el teléfono. Secuestrar el desplazamiento (scroll hijacking). Cursor propio.
- Animar `box-shadow`, `filter`, medidas o posición (ver §9). `transition-all`.
- Curvas con rebote o elásticas; curvas fuera de `ease-ccr`.
- Zoom, paralaje o hover sobre los píxeles de una foto.
- Líneas o curvas decorativas que se dibujan con el tiempo.
- Hover sin `(hover: hover) and (pointer: fine)`; elemento con hover que se mueve a sí mismo.
- `will-change` fijo; bucles que siguen corriendo fuera de la vista o con la pestaña oculta.
- El «apagón» global de `prefers-reduced-motion` (`0.01ms`).
- Texto cortado (`truncate`, `line-clamp`, «…»); estados solo por color; íconos de visto (✓) como adorno; fotos inventadas o datos inventados.
- El mismo efecto repetido en todas las páginas.

## 16. Revisión antes de subir

- [ ] Ni `transition-all` ni `shadow-[…]` nuevos, ni curvas o duraciones fuera de las tablas, ni nada de la lista de §15.
- [ ] Probado con «reducir movimiento» activado y con el teclado (el foco se ve).
- [ ] A 360 px: sin desplazamiento horizontal y sin texto cortado.
- [ ] Pro: nada pasa de 250 ms (salvo la entrada de hojas, ver §8).
- [ ] Datos compartidos por `useDatoDeSesion`: ir y volver entre pantallas no repite peticiones ni enseña esqueletos (§12.1).
- [ ] Anotado en `docs/testing-notes.md`.
