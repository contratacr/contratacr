/** Copies text; without clipboard permission it uses the old way. True when it was copied. */
export async function copiarTexto(texto: string): Promise<boolean> {
  try { await navigator.clipboard.writeText(texto); return true; } catch { /* sigue con el camino viejo */ }
  const area = document.createElement("textarea");
  area.value = texto;
  area.readOnly = true;
  area.style.cssText = "position:fixed;top:0;opacity:0;font-size:16px";
  document.body.appendChild(area);
  area.select();
  let ok = false;
  try { ok = document.execCommand("copy"); } catch { /* nada más que hacer */ }
  area.remove();
  return ok;
}
