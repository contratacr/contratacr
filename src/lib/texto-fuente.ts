/**
 * ¿Lo que escribió la IA salió de lo que dijo la persona? Compara las raíces de
 * las palabras (cuatro letras: «cambiar» y «cambio» son la misma). Puro: lo usan
 * la cotización, el currículum y la carta con IA.
 */
const VACIAS = new Set(["para", "con", "los", "las", "del", "una", "uno", "que", "por", "sus", "the", "and", "for", "with", "obra", "mano", "trabajo", "work"]);
export const sinTildes = (t: string) => t.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
const raices = (t: string) => (sinTildes(t).match(/[a-z]{3,}/g) ?? []).filter((w) => !VACIAS.has(w)).map((w) => w.slice(0, 4));
/** Al menos la mitad de las palabras de la frase están en la fuente. */
export function seApoyaEn(frase: string, fuente: string): boolean {
  const base = new Set(raices(fuente)), propias = raices(frase);
  return propias.filter((r) => base.has(r)).length * 2 >= propias.length;
}
/** Todas las palabras están en la fuente (nombres de personas y empresas). */
export function dichoTalCual(nombre: string, fuente: string): boolean {
  const dichas = new Set(sinTildes(fuente).match(/[a-z0-9]+/g) ?? []);
  return (sinTildes(nombre).match(/[a-z0-9]+/g) ?? []).every((w) => dichas.has(w));
}
