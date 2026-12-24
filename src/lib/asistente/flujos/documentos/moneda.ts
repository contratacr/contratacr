import { plano } from "./_comun";
import { numerosDichos } from "./numeros";
import { TELEFONO } from "@/lib/quote-ai";

/**
 * DOLLARS READ BY THE RULES (24-Dec-2026), for when the model does not answer. The reader of lines and amounts works in whole colones:
 * here every amount in dollars goes to it in cents («$1,250.50» → «₡125050») and comes back as it was said. Nothing is converted. Pure.
 */
export type Moneda = "USD" | "CRC";
export type EnCentavos = { texto: string; /** The amounts in dollars, in cents. */ usd: number[]; /** «$45.000» with the sign alone: it can be colones. */ duda: number[] };
const N = String.raw`\d{1,3}(?:[.,]\d{3})+(?:[.,]\d{1,2})?|\d+(?:[.,]\d{1,2})?`, PALABRA = String.raw`(?:us\s*)?(?:d[oó]lares|dollars|d[oó]lar|dollar|usd|bucks)`;
const DOLAR = new RegExp(String.raw`(?:(?:USD?\s*)?\$|USD\s)\s*(${N})(?![\d])(\s*(?:mil|thousand|k)(?!\p{L}))?(\s*${PALABRA}(?!\p{L}))?|(?<![\p{L}\d₡$.,])(${N})(\s*(?:mil|thousand|k))?(?:\s*${PALABRA}(?!\p{L})|\$)`, "giu");
/** Written with the sign alone, from here on it can be colones: it is asked. */
const MUCHO = 20_000;
const cifra = (s: string): number => { const m = /^(\d{1,3}(?:[.,]\d{3})+)(?:[.,](\d{1,2}))?$/.exec(s); return m ? Number(`${m[1].replace(/[.,]/g, "")}.${m[2] ?? 0}`) : Number(s.replace(",", ".")); };
const NO_ES_MONTO = String.raw`(?!\s*(?:mil|thousand|k|colones|colon|cols?|%|por\s+ciento|percent|d[ií]as?|days?|semanas?|weeks?|mes(?:es)?|months?|a[ñn]os?|years?|horas?|hours?|x|metros?|m2|kilos?|personas|people)(?!\p{L}))`;
const ANTES = String.raw`(?:(?<=(?:^|[\s,;(])(?:a|at|es|is|en|por|for|to|vale|cuesta|cobro|costs?|era|was|cada\s+un[oa]|each|of|de|y|and)\s+|[:=]\s*)|(?<=^\s*)|(?<=\p{L}\s+)(?=[\d.,]+\s*(?:$|[,;.\n]|(?:y|and|cada|each|c\/u|por\s+unidad)(?!\p{L}))))`;
const SIGUE = String.raw`(?=\s*(?:$|[,;.)\n]|(?:y|and|each|cada|c\/u|por|for|per|no|not|la|el|the|instead|apiece|en\s+total|total|in\s+total)(?!\p{L})))`;
/** An amount with no currency, where a price goes: «labor 450», «the cleaning is 110», «450 for labor». Never a quantity, days or a phone. */
const SUELTO = new RegExp(String.raw`(?<![\p{L}\d₡$.,-])${ANTES}(${N})(?![\d-])${NO_ES_MONTO}${SIGUE}`, "giu");
export function enCentavos(texto0: string, sueltos = false): EnCentavos {
  const usd: number[] = [], duda: number[] = [];
  // «Cien dólares», «mil quinientos dólares».
  let texto = texto0; for (const n of numerosDichos(texto0).reverse()) if (new RegExp(`^\\s*${PALABRA}(?!\\p{L})`, "iu").test(texto0.slice(n.end)) && !/^[\d.,]+$/.test(texto0.slice(n.index, n.end).trim())) texto = texto.slice(0, n.index) + n.valores[0] + texto.slice(n.end);
  const pone = (n: number) => { const c = Math.round(n * 100); usd.push(c); return `₡${c}`; };
  texto = texto.replace(/(\d)\s*\/\s*(?=(?:hora|hour|hr|d[ií]a|day|visita|visit|unidad|unit|metro|meter)(?!\p{L}))/giu, "$1 por ");
  texto = texto.replace(DOLAR, (todo, a?: string, mil?: string, dicho?: string, b?: string, mil2?: string) => {
    const n = cifra((a ?? b)!) * (mil || mil2 ? 1000 : 1);
    if (a && !dicho && n >= MUCHO && !/usd?/i.test(todo)) duda.push(Math.round(n * 100));
    return pone(n);
  });
  // «$40 each and 25 for the brushes»: the second one is in dollars too.
  if (usd.length && !hablaDeColones(texto0)) texto = texto.replace(/(?<=₡\d+(?:\s+(?:each|cada\s+un[oa]|per\s+\p{L}+|por\s+\p{L}+))?\s*(?:,\s*)?(?:y|and|plus|m[aá]s)\s+)(\d{2,4}(?:\.\d{1,2})?)(?=\s+(?:for|por)\s+(?:the|my|el|la|los|las)\s+\p{L}{3})/giu, (x) => pone(Number(x)));
  if (sueltos) texto = texto.replace(new RegExp(TELEFONO.source, "g"), (x) => (/^(?:19|20)/.test(x) ? x : " ".repeat(1))).replace(SUELTO, (_t, n: string) => pone(cifra(n)));
  return { texto, usd, duda };
}
/** Something about dollars is said, with or without an amount. */
export const hablaDeDolares = (t: string) => /\$|\b(?:dolar(?:es)?|dollars?|usd|bucks)\b/.test(plano(t));
export const hablaDeColones = (t: string) => /₡|\b(?:colones|colon|crc|mil|thousand|miles)\b/.test(plano(t));
/** «Mano de obra 450, pintura 120», «450 for labor and 120 for paint»: every piece has its amount and none says the currency. */
export function sinMoneda(texto: string): boolean {
  if (hablaDeDolares(texto) || hablaDeColones(texto) || TELEFONO.test(texto)) return false;
  const trozos = texto.split(/[,;\n]+|\s+(?:y|and)\s+/i).map((x) => x.trim()).filter(Boolean), num = String.raw`\d{2,3}(?:[.,]\d{2})?`;
  return trozos.length > 1 && trozos.every((x) => new RegExp(String.raw`^\p{L}[^\d]{2,60}?\s+(?:(?:a|en|at|for)\s+)?${num}$|^${num}\s+(?:por|for|de|of)\s+[^\d]{3,60}$`, "iu").test(x) && !/(?:\bx|\bpor|\bde|\bn[uú]mero|\brin|\bcasa)\s+\d+$/i.test(x));
}
