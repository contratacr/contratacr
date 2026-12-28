/**
 * Abre el selector de archivos sin perder el teclado (dueño, 2026-12-27: al tocar adjuntar se cerraba y no volvía).
 * Android y computadora: el teclado no se toca. iPhone: el sistema cierra el teclado al mostrar su menú (fototeca, cámara,
 * archivos); la barra de escribir baja y el menú quedaba en el aire (2026-12-23). Ahí se cierra primero, se espera a que la barra
 * llegue abajo y entonces se abre. En todos, al elegir o cancelar se vuelve al campo donde se escribía y el teclado se abre otra vez.
 * El iPhone avisa del alto real cuando
 * el teclado ya terminó de bajar: hasta entonces la barra puede estar en su sitio y el menú salir igual en el aire.
 * El campo de archivos tiene que tener la caja del botón (`CAMPO_SOBRE_EL_BOTON`), porque de ella cuelga el menú; un campo con
 * `hidden` no tiene caja. La espera no pasa de 800 ms: el navegador solo deja abrir archivos poco después del toque.
 */
const esIphone = () => /iPhone|iPad|iPod/.test(navigator.userAgent) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);

/** El área visible ya volvió al alto que tiene sin teclado. */
const sinTeclado = () => {
  const alto = parseFloat(document.documentElement.style.getPropertyValue("--ccr-alto-sin-teclado")), vv = window.visualViewport;
  return !vv || !alto || (vv.height >= alto - 2 && vv.offsetTop < 1);
};

export function abrirArchivos(campo: HTMLInputElement | null) {
  if (!campo) return;
  const raiz = document.documentElement;
  const activo = document.activeElement;
  if (!raiz.hasAttribute("data-keyboard-visible") || !(activo instanceof HTMLElement)) { campo.click(); return; }
  const fin = new AbortController();
  const volver = () => {
    fin.abort();
    // Si mientras tanto pasó a otro campo o esa pantalla ya no está, no se le quita.
    const ahora = document.activeElement;
    if (activo.isConnected && (!ahora || ahora === document.body || ahora === campo)) activo.focus({ preventScroll: true });
  };
  campo.addEventListener("change", volver, { signal: fin.signal });
  campo.addEventListener("cancel", volver, { signal: fin.signal });
  if (!esIphone()) { campo.click(); return; }
  activo.blur();
  const inicio = performance.now();
  let antes = campo.getBoundingClientRect().top;
  let quietos = 0;
  const mirar = () => {
    const pasado = performance.now() - inicio;
    const ahora = campo.getBoundingClientRect().top;
    quietos = !raiz.hasAttribute("data-keyboard-visible") && sinTeclado() && Math.abs(ahora - antes) < 1 ? quietos + 1 : 0;
    antes = ahora;
    if (quietos >= 3 || pasado > 800) campo.click();
    else window.setTimeout(mirar, 30);
  };
  window.setTimeout(mirar, 30);
}

/** Va en el botón de adjuntar: tocarlo o dejarlo pulsado no le quita el teclado al campo donde se escribe. */
export const NO_QUITA_EL_TECLADO = {
  onMouseDown: (evento: { preventDefault: () => void }) => evento.preventDefault(),
  onContextMenu: (evento: { preventDefault: () => void }) => evento.preventDefault(),
};

/** El campo ocupa el lugar del botón, sin verse ni recibir toques. */
export const CAMPO_SOBRE_EL_BOTON = "pointer-events-none absolute left-0 top-1/2 h-10 w-10 -translate-y-1/2 opacity-0";
