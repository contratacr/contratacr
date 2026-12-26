/** Tallest the message box grows; from there its own text scrolls. */
const ALTO_MAXIMO = 144;

/**
 * Grows a message box with its text without moving the conversation above it (owner 2026-12-24: from the second line on,
 * every key made the chat shake). Measuring needs the box at one line for an instant; the list above took that room, its
 * scroll was cut, and it stayed 24 px off until the next correction. The row keeps its height while measuring, and a list
 * that was at its end is still at its end in the same frame.
 */
export function ajustarCampo(campo: HTMLTextAreaElement | null, lista?: HTMLElement | null) {
  if (!campo) return;
  const fila = campo.parentElement;
  const alFinal = !!lista && lista.scrollHeight - lista.scrollTop - lista.clientHeight < 40;
  const antes = campo.style.height;
  const altoDeLaFila = fila?.style.height ?? "";
  if (fila) fila.style.height = `${fila.getBoundingClientRect().height}px`;
  campo.style.height = "auto";
  // scrollHeight leaves the border out: without it the second line did not fit by 2 px and the text shifted inside the box.
  const necesario = campo.scrollHeight + campo.offsetHeight - campo.clientHeight;
  const alto = `${Math.min(necesario, ALTO_MAXIMO)}px`;
  campo.style.height = alto;
  campo.style.overflowY = necesario > ALTO_MAXIMO ? "auto" : "hidden";
  if (fila) fila.style.height = altoDeLaFila;
  if (alFinal && lista && alto !== antes) lista.scrollTop = lista.scrollHeight;
}
