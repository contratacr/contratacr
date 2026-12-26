/** Texto de modelo sin llenar: «[su logro principal]». El mismo criterio que avisa en el generador (documento.ts). */
export const PLACEHOLDER = /\[[^\]]+\]/;

/** The paragraph without the sentences that still have [something] to fill in, for who has nothing to add there. */
export const sinLoPendiente = (texto: string): string => texto.split(/(?<=[.!?\]])\s+/).filter((f) => !PLACEHOLDER.test(f)).join(" ")
  .replace(/^También tengo /, "Tengo ").replace(/^I also have /, "I have ").trim();

/** ¿Queda algún [corchete] en cualquier texto del documento? Recorre la estructura: los guardados viejos no traen todos los campos. */
export function quedaPorCompletar(valor: unknown): boolean {
  if (typeof valor === "string") return PLACEHOLDER.test(valor);
  if (Array.isArray(valor)) return valor.some(quedaPorCompletar);
  return !!valor && typeof valor === "object" && Object.values(valor).some(quedaPorCompletar);
}
