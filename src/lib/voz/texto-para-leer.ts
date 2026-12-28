/**
 * Reading an answer aloud: what is said and how much of it. Pure (no imports), shared by the route and the browser.
 * Aura takes up to 2,000 characters per request; ours stays far below, so one answer is always one request.
 */
export type IdiomaDeLectura = "es" | "en";
export const LECTURA_MAX = 600;
export const LECTURA_POR_MINUTO = 6, LECTURA_POR_DIA = 20;
/**
 * Readings per UTC day for the whole app. Aura costs $0.030 per 1,000 characters, so the worst day is
 * 40 readings x 600 characters = 24,000 characters = $0.72. Past it, people hear their phone's own voice.
 */
export const LECTURA_TOPE_DIARIO = 40;

/**
 * Answers are read with the phone's own voice (owner 2026-12-27: free, without limits or another service that can fail). With `true` they
 * go through the paid voice below again, and the phone's stays as the way out.
 */
export const LECTURA_CON_SERVIDOR: boolean = false;

/** The assistant speaks with a man's voice (owner 2026-12-27; he asked for neutral Spanish, not Mexican nor from Spain). Aura-2 as Cloudflare lists them: Aquila (Latin American, expressive and confident) and Orion (American). */
export const VOCES = {
  es: { modelo: "@cf/deepgram/aura-2-es", speaker: "aquila" },
  en: { modelo: "@cf/deepgram/aura-2-en", speaker: "orion" },
} as const;

const RESTO = { es: " El resto está en la pantalla.", en: " The rest is on the screen." };
const NUMERO = "\\d{1,3}(?:[ .,]\\d{3})+(?![\\d])(?:[.,]\\d{1,2}(?!\\d))?|\\d+(?:[.,]\\d{1,2}(?!\\d))?";

function dinero(texto: string, signo: string, nombre: string, lang: IdiomaDeLectura): string {
  // "₡15 000 - ₡25 000" is a range, not a subtraction.
  const rango = new RegExp(`(${signo} ?(?:${NUMERO})) ?[-–—] ?(?=${signo}? ?\\d)`, "g");
  const monto = new RegExp(`${signo} ?(${NUMERO})(?: (mil|millón|millones|thousand|million)\\b)?(?: de)?(?: ${nombre}\\b)?(?: ?/ ?(?=\\p{L}))?`, "giu");
  return texto.replace(rango, lang === "en" ? "$1 to " : "$1 a ").replace(monto, (todo: string, n: string, escala?: string) => {
    const cifra = n.replace(/[.,]00$/, "");
    const unidad = escala ? ` ${escala}${/^mill(?:ón|ones)$/i.test(escala) ? " de" : ""}` : "";
    const cola = /\/ ?$/.test(todo) ? (lang === "en" ? " per " : " por ") : / de$/.test(todo) && !escala ? " de" : "";
    return `${cifra}${unidad} ${nombre}${cola}`;
  });
}

/** What a voice should say: no markdown, addresses or emoji; colones by name; each line of a list as a sentence. */
export function textoParaLeer(crudo: unknown, lang: IdiomaDeLectura): string {
  if (typeof crudo !== "string") return "";
  let t = crudo.normalize("NFC").replace(/\r\n?/g, "\n").replace(/[^\S\n]+/g, " ")
    .replace(/```[^\n]*\n?/g, "")
    .replace(/!\[([^\]]*)\]\([^)]*\)/g, "$1").replace(/\[([^\]]+)\]\([^)]*\)/g, "$1")
    .replace(/\(?\b(?:https?:\/\/|www\.)[^\s)]*[^\s).,;:!?]\)?/gi, "")
    .replace(/\b(?:[a-z0-9-]+\.)+(?:com|cr|org|net|app)\/[^\s)]*[^\s).,;:!?]/gi, "")
    .replace(/[\p{Regional_Indicator}\p{Extended_Pictographic}\p{Emoji_Modifier}\u200d\u20e3\ufe0f]/gu, "");
  t = t.split("\n").map((linea) => {
    const l = linea.replace(/^ *(?:>+ *)?(?:#{1,6} +|[-*+•·–—] +|\d{1,2}[.)] +)?/, "")
      .replace(/^\|?[ :|-]*$/, "").replace(/ *\| */g, ", ")
      .replace(/(\*\*|__|~~|`)/g, "").replace(/(^|[^\p{L}\d])[*_]([^*_]+)[*_](?![\p{L}\d])/gu, "$1$2")
      .replace(/ +· +/g, ", ").replace(/^[, ]+|[, ]+$/g, "");
    return !/[\p{L}\d]/u.test(l) ? "" : /[.!?:;…]["')]?$/.test(l) ? l : `${l}.`;
  }).filter(Boolean).join(" ");
  t = dinero(dinero(t, "₡", "colones", lang), "\\$", lang === "en" ? "dollars" : "dólares", lang);
  return t.replace(/\( *\)/g, "").replace(/ +/g, " ").replace(/ +([.,;:!?])/g, "$1").trim();
}

/** Long answers stop at the end of a sentence (or of a word) and say that there is more on the screen. */
export function recortarLectura(texto: string, lang: IdiomaDeLectura, max = LECTURA_MAX): string {
  if (texto.length <= max) return texto;
  const trozo = texto.slice(0, max - RESTO[lang].length);
  const frase = Math.max(...[". ", "! ", "? "].map((fin) => trozo.lastIndexOf(fin)));
  if (frase > trozo.length / 3) return trozo.slice(0, frase + 1) + RESTO[lang];
  const palabra = trozo.slice(0, -1).lastIndexOf(" ");
  return trozo.slice(0, palabra > 0 ? palabra : -1).replace(/[\s,;:.]+$/, "") + "." + RESTO[lang];
}
