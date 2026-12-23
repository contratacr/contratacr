/**
 * Abre el selector de archivos. En el iPhone el sistema cierra el teclado al mostrar su menú (fototeca, cámara, archivos): la
 * barra de escribir baja y el menú quedaba en el aire (dueño, 2026-12-23). Con el teclado abierto se cierra primero, se espera a
 * que la barra llegue abajo y entonces se abre. El campo tiene que tener la caja del botón (`CAMPO_SOBRE_EL_BOTON`), porque de
 * ella cuelga el menú; un campo con `hidden` no tiene caja.
 * La espera no pasa de 450 ms: el navegador solo deja abrir archivos poco después del toque.
 */
export function abrirArchivos(campo: HTMLInputElement | null) {
  if (!campo) return;
  const raiz = document.documentElement;
  const activo = document.activeElement;
  if (!raiz.hasAttribute("data-keyboard-visible") || !(activo instanceof HTMLElement)) { campo.click(); return; }
  activo.blur();
  const inicio = performance.now();
  let antes = campo.getBoundingClientRect().top;
  let quietos = 0;
  const mirar = () => {
    const pasado = performance.now() - inicio;
    const ahora = campo.getBoundingClientRect().top;
    quietos = !raiz.hasAttribute("data-keyboard-visible") && Math.abs(ahora - antes) < 1 ? quietos + 1 : 0;
    antes = ahora;
    if (quietos >= 3 || pasado > 450) campo.click();
    else window.setTimeout(mirar, 30);
  };
  window.setTimeout(mirar, 30);
}

/** El campo ocupa el lugar del botón, sin verse ni recibir toques. */
export const CAMPO_SOBRE_EL_BOTON = "pointer-events-none absolute left-0 top-1/2 h-10 w-10 -translate-y-1/2 opacity-0";
