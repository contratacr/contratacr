/**
 * Lo que se guarda como texto de una solicitud (2026-12-28): la frase de la persona, tal cual, y en renglones aparte lo
 * opcional que marcó («A domicilio») o escribió (un barrio o punto conocido). Va en el mismo campo de siempre
 * (projects.description): no hay columnas nuevas. Aquí nada se recorta: los campos limitan lo que se puede escribir.
 */
export const PEDIDO_MAX = 300;
export const REFERENCIA_MAX = 80;
/** Conjuntos de preguntas (guided-questions.ts) que no preguntan dónde y donde sí aplica «a domicilio». */
export const CONJUNTOS_CON_CASILLA_DE_DOMICILIO: readonly string[] = ["appliances", "tailoring", "upholstery", "bike", "item_repair"];

const DOMICILIO = /\ba domicilio\b|\ben mi casa\b|\bvengan? a (?:mi|la) casa\b|\bat my (?:home|house|place)\b|\bhome (?:visit|service)\b|\bhouse call\b|\bcome to my\b/i;

/** La frase ya pide que lleguen donde la persona. */
export const diceADomicilio = (frase: string) => DOMICILIO.test(frase);

export type Opcionales = { aDomicilio?: boolean; referencia?: string };

const ROTULOS = {
  es: { domicilio: "A domicilio", referencia: "Referencia" },
  en: { domicilio: "At my place", referencia: "Landmark" },
};
const rotulos = (locale: string) => ROTULOS[locale as "en"] ?? ROTULOS.es;

function renglones(frase: string, o: Opcionales, locale: string): string[] {
  const referencia = (o.referencia ?? "").replace(/\s+/g, " ").trim();
  return [
    o.aDomicilio && !diceADomicilio(frase) ? rotulos(locale).domicilio : "",
    referencia ? `${rotulos(locale).referencia}: ${referencia}` : "",
  ].filter(Boolean);
}

export function unirPedido(frase: string, o: Opcionales, locale: string): string {
  return [frase.trim(), ...renglones(frase, o, locale)].filter(Boolean).join("\n");
}

/** Cuántos caracteres puede tener la frase para que todo junto quepa. */
export function espacioParaFrase(frase: string, o: Opcionales, locale: string): number {
  const aparte = renglones(frase, o, locale).reduce((n, r) => n + r.length + 1, 0);
  return PEDIDO_MAX - aparte;
}

/** Cuántos caracteres puede tener la referencia con la frase que ya hay. 0: no cabe. */
export function espacioParaReferencia(frase: string, aDomicilio: boolean, locale: string): number {
  const ocupado = unirPedido(frase, { aDomicilio }, locale).length;
  const rotulo = rotulos(locale).referencia.length + ": ".length + (ocupado ? 1 : 0);
  return Math.max(0, Math.min(REFERENCIA_MAX, PEDIDO_MAX - ocupado - rotulo));
}
