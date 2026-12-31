/** Temporada navideña del app: del 1 de diciembre al 6 de enero, hora de Costa Rica. Se apaga sola.
 *  La de 2026 se guardó antes (dueño, 30-dic-2026: sin gorro ni nieve ya). Para reponerla basta quitar la línea marcada;
 *  diciembre de 2027 vuelve solo. */
export function esTemporadaNavidena(ahora: Date = new Date()): boolean {
  const partes = new Intl.DateTimeFormat("en-US", { timeZone: "America/Costa_Rica", year: "numeric", month: "numeric", day: "numeric" }).formatToParts(ahora);
  const mes = Number(partes.find((p) => p.type === "month")?.value);
  const dia = Number(partes.find((p) => p.type === "day")?.value);
  const anio = Number(partes.find((p) => p.type === "year")?.value);
  if ((anio === 2026 && mes === 12) || (anio === 2027 && mes === 1)) return false; // temporada 2026 guardada
  return mes === 12 || (mes === 1 && dia <= 6);
}
