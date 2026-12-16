/** Temporada navideña del app: del 1 de diciembre al 6 de enero, hora de Costa Rica. Se apaga sola. */
export function esTemporadaNavidena(ahora: Date = new Date()): boolean {
  const partes = new Intl.DateTimeFormat("en-US", { timeZone: "America/Costa_Rica", month: "numeric", day: "numeric" }).formatToParts(ahora);
  const mes = Number(partes.find((p) => p.type === "month")?.value);
  const dia = Number(partes.find((p) => p.type === "day")?.value);
  return mes === 12 || (mes === 1 && dia <= 6);
}
