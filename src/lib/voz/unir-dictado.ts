/**
 * Joins the pieces a speech engine returns. Chrome on Android repeats the whole phrase in every piece («quiero», «quiero
 * un», «quiero un plomero»); the others return consecutive pieces. A piece that continues the previous one replaces it.
 */
const llano = (s: string) => s.trim().toLowerCase().replace(/[.,;:!?¡¿]/g, "").replace(/\s+/g, " ");
export function unirDictado(trozos: string[]): string {
  const salida: string[] = [];
  for (const trozo of trozos) {
    const texto = trozo.trim();
    if (!texto) continue;
    const previo = salida.at(-1);
    if (previo !== undefined && `${llano(texto)} `.startsWith(`${llano(previo)} `)) salida[salida.length - 1] = texto;
    else salida.push(texto);
  }
  return salida.join(" ");
}
