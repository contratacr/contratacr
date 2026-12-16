# Reglas de diseño y movimiento de ContrataCR

Fecha: 2026-12-16. Este documento manda sobre `contratacr-design-guide.md` en tipografía, radios, sombras y movimiento.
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
5. El sitio no debe verse genérico: nada de degradados morado-azul, brillos oscuros, tarjetas dentro de tarjetas ni rebotes en superficies grandes.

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

## 7. Movimiento: curvas

| Token (utilidad) | Curva | Para qué |
|---|---|---|
| `ease-ccr` (también `ease-out` y `transition` por defecto) | `cubic-bezier(.22,1,.36,1)` | casi todo: entradas, colores, sombras, tocar |
| `ease-hoja` | `cubic-bezier(.32,.72,0,1)` | hojas desde abajo y paneles laterales (curva de iOS) |
| `ease-rebote` | `cubic-bezier(.34,1.5,.64,1)` | SOLO elementos chicos: ícono, chip, interruptor, gorro. Nunca superficies ni Pro |
| `ease-salida` | `cubic-bezier(.4,0,1,1)` | salidas (cerrar hoja o menú) |
| `linear` | — | solo barras de progreso y lo que avanza con el desplazamiento |

Prohibido: `ease-in` en entradas, rebote o elástico en superficies grandes, y resortes que no se puedan interrumpir.

## 8. Movimiento: duraciones

| Interacción | Duración |
|---|---|
| Respuesta al tocar (hundirse, color) | 80–150 ms |
| Hover, foco, cambio de color o sombra | 150–200 ms |
| Menú, desplegable, tooltip, píldora deslizante | 150–220 ms |
| Cambio de pantalla (View Transition) | 200 ms; morph de foto/avatar 340 ms |
| Hoja o panel que entra | 280–400 ms (`ease-hoja`) |
| Cualquier salida | ≈ 60 % de la entrada, máx. 240 ms (`ease-salida`) |
| Pantallas de trabajo de Pro (Administrar mi negocio) | ≤ 250 ms: cambio de pantalla, respuesta, listas; sin cascadas. Las hojas siguen la fila de hojas (pendiente: bajarlas a 250 ms en Pro) |

- Nada de interfaz pasa de 400 ms. Las excepciones son decorativas y no bloquean: la portada, la nieve y la barra del héroe.
- Una cascada (stagger) va de 24 a 40 ms por elemento, con un máximo de 6 elementos.

## 9. Qué se anima y qué no

- Solo se animan `transform`/`translate`/`scale`, `opacity`, colores, `box-shadow` y `filter`.
- Nunca se animan `width`, `height`, `max-height`, `top`/`left`, `padding`, `margin` ni `grid-template-*` en elementos grandes. Excepciones: los puntos de carrusel de 6 px y el plegado con `grid-template-rows` 0fr/1fr. Las barras de progreso se mueven con `translateX` dentro de su riel.
- Nunca se usa `transition-all`. Se usa `transition` (la lista por defecto de Tailwind, sin medidas) o una lista explícita.
- Una entrada empieza en `scale(.93–.97)` y nunca en `scale(0)`. Los menús se abren desde el botón que los abrió (`transform-origin`).
- No se anima: lo que se ve al abrir la pantalla, las acciones de teclado repetidas, escribir, cambiar de pestaña en Pro ni el contenido que llega por datos.
- Aparecer al bajar (`view()`) se usa solo debajo de la primera pantalla y sin relleno (`fill none`).
- Entre pantallas se usan View Transitions nativas. Sin soporte, se navega sin animación.

## 10. Menos movimiento (`prefers-reduced-motion`)

- Toda animación nueva lleva su guarda: se quita el desplazamiento y queda a lo sumo un fundido corto. También se puede usar `motion-safe:`.
- Se apagan las View Transitions, la respuesta `.ccr-toque`, el `view()` y la rotación del héroe.
- Los indicadores de carga siguen visibles pero quietos (la barra queda fija). `animate-spin` puede seguir girando.
- Excepción aprobada: la nieve navideña.

## 11. Tocar y foco

- El área de toque mínima es de 44 × 44 px. Si el botón se ve más chico (`Button` sm o icon, botones de cabecera, la X de las ventanas), `.ccr-boton-tactil` agranda la zona tocable sin cambiar el dibujo.
- Al tocar, `.ccr-toque` hunde el elemento a `scale(.97)`, o `.985` en tarjetas de computadora. Con ratón, la tarjeta solo cambia de sombra.
- El foco con teclado (`:focus-visible`) siempre se ve: anillo azul de 2 px con separación de 2 px. Los campos usan su propio `ring-2`.
- Nunca se pone `outline-none` sin un reemplazo visible.
- Entre dos objetivos tocables hay al menos 8 px. Los toques son instantáneos: no se espera a la animación para responder.

## 12. Carga y estados vacíos

- El primer pintado es inmediato. El HTML del servidor ya trae lo visible y no hay un parpadeo de esqueleto → contenido → esqueleto.
- El esqueleto tiene la forma del contenido real (como prod) y aparece una sola vez. Si la respuesta llega antes de 200–350 ms, no se muestra nada.
- La barra superior de carga solo aparece si el cambio tarda más de 350 ms.
- El estado vacío lleva un ícono, una frase que explica, una acción principal y nada más. No se muestran ilustraciones genéricas.
- Los errores dicen qué pasó y qué hacer, con un botón para reintentar.

## 13. Fotos e íconos

- Solo se usan fotos reales del negocio o de la persona, incluidas las de Google Maps o redes con crédito. Nunca de banco presentadas como propias ni generadas.
- Cada sección o categoría tiene una foto y un ícono mejorado, siempre los mismos en todo el sitio.
- No se pone un ícono decorativo encima de cada título (anti-patrón de Impeccable): el ícono es por sección, no por encabezado.

## 14. Textos

- Siempre se trata de «usted» («Cuéntenos», «Guarde»). En el CV y la carta, el texto va en primera persona.
- Se dice «negocio», nunca «empresa».
- El tono es profesional y claro, sin jerga. Los botones dicen la acción («Guardar cambios», no «OK»).
- Nunca se corta un texto: nada de `truncate`, `line-clamp` ni «…» en lo que la persona necesita leer. Se ajusta en varias líneas.

## 15. Revisión antes de subir

- [ ] Ni `transition-all` ni `shadow-[…]` nuevos, ni curvas o duraciones fuera de las tablas.
- [ ] Probado con «reducir movimiento» activado y con el teclado (el foco se ve).
- [ ] A 360 px: sin desplazamiento horizontal y sin texto cortado.
- [ ] Pro: nada pasa de 250 ms (salvo la entrada de hojas, ver §8).
- [ ] Anotado en `docs/testing-notes.md`.
