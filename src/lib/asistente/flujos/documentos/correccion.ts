import type { Campo, Datos } from "@/lib/asistente/flujos/tipos";
import { CORREO, dicho, mayuscula, plano, sinPunto, txt, una } from "./_comun";
import { telefonoEn } from "./lineas";

/** «EL TELÉFONO ESTÁ MAL», without the new one: what is wrong stops counting and the right one is asked. Shared by the documents. Pure. */
export type Dato = "telefono" | "correo" | "nombre" | "puesto" | "cliente" | "precio" | "fechas" | "lugar";
const DATOS: [Dato, RegExp][] = [
  ["telefono", /\b(?:tel\w*|cel\w*|whats?\s?app|numero(?: de (?:tel\w*|cel\w*))?|phone(?: number)?|cell(?: phone)?|number)\b/], ["correo", /\b(?:correo|e ?-?mail)\b/],
  ["precio", /\b(?:precio|monto|costo|price|amount|cost)\b/], ["fechas", /\b(?:anos|fechas?|years|dates?)\b/], ["cliente", /\b(?:client[ea]|client|customer)\b/], ["puesto", /\b(?:puesto|cargo|oficio|position|job title)\b/], ["lugar", /\b(?:lugar|empresa|place|company)\b/], ["nombre", /\b(?:nombre|name|apellidos?|last name)\b/],
];
const MAL = /^(?:(?:no|ay|uy|perdon|disculpe|pero|but|sorry|wait|espere|actually|creo que|i think|oh|y|and)[\s,.]+)*(?:(?:el|la|los|las|mi|mis|su|the|my|his|her|their|ese|esa|that)\s+)?([a-z][a-z -]{2,45}?)\s+(?:(?:que puse |i gave )?(?:esta|estan|is|are|was|were|quedo|salio)\s+(?:mal|equivocad[oa]s?|incorrect[oa]s?|wrong|incorrect|not right|not correct|mal escrit[oa]s?|misspelled)|no\s+(?:es|son|esta|estan)\s+(?:correct[oa]s?|ese|esa|esos|esas|asi|bien)|(?:isn'?t|is not|are not|aren'?t)\s+(?:right|correct))\b/;
/** What they say is wrong, and the words that named it. */
export function loQueEstaMal(texto: string): { dato: Dato; que: string; resto: string } | null {
  const t = plano(texto).replace(/[¡!]/g, ""), m = MAL.exec(t); if (!m) return null;
  const d = DATOS.find(([, r]) => r.test(m[1]));
  return d ? { dato: d[0], que: m[1], resto: t.slice(m[0].length).replace(/^[\s,.;:]+/, "") } : null;
}
export const campoCorrige: Campo = { clave: "corrige", tipo: "texto", generado: true, extraer: false, max: 12, etiqueta: dicho("", ""), pregunta: dicho("", ""), mostrar: () => "" };
const PIDE = { telefono: dicho("¿Cuál es el teléfono correcto?", "What is the right phone number?"), correo: dicho("¿Cuál es el correo correcto?", "What is the right email?"), nombre: dicho("¿Cómo se escribe el nombre completo?", "How is the full name written?") };
type Pedido = keyof typeof PIDE;
export const seVuelveAPedir = (d: Dato): d is Pedido => d in PIDE;
export const campoCorreccion: Campo = {
  clave: "correccion", tipo: "texto", obligatorio: false, extraer: false, max: 160, etiqueta: dicho("Dato por corregir", "Detail to correct"), aplica: (d) => !!d.corrige,
  pregunta: (d) => PIDE[txt(d.corrige) as Pedido] ?? dicho("¿Cómo debe quedar?", "What should it say?"), leer: () => null, mostrar: () => "",
  noEntendi: dicho("Escríbalo completo, por ejemplo: 8888 1234.", "Write it in full, for example: 8888 1234."),
};
/** The value they gave for what was wrong. */
export function valorCorrecto(dato: string, texto: string): string {
  if (dato === "telefono") return telefonoEn(texto);
  if (dato === "correo") return CORREO.exec(texto)?.[0].toLowerCase() ?? "";
  const n = una(sinPunto(texto.replace(/^\s*(?:es|is|it'?s|me llamo|mi nombre es|my name is|se escribe|soy)\s+/i, "")), 80);
  return /^\p{L}[\p{L}'’. -]{2,}$/u.test(n) && n.split(" ").length <= 6 ? mayuscula(n) : "";
}
export const sinCorregir = (d: Datos): Datos => { const { corrige: _, correccion: __, ...x } = d; void _; void __; return x; };

const INICIO = String.raw`^\s*(?:(?:no|ay|uy|perd[oó]n|disculpe|me\s+equivoqu[eé]|en\s+realidad|sorry|actually|wait|oops|pero|but)[\s,.:;]+)*?(?:(?:el|la|the)\s+(?:precio|monto|cantidad|fecha|nombre|cliente|clienta|price|amount|quantity|date|name|client|customer)\s+(?=(?:no\s+)?(?:es|era|fue|is|was)(?!\p{L})))?`;
const NO_ERA = String.raw`(?:no\s+(?:es|era|fue|son|eran|fueron)|(?:it\s+|that\s+|they\s+)?(?:is|was|were|are)(?:\s+not|n['’]?t)|it['’]?s\s+not|not)`, ES = String.raw`(?:es|era|fue|son|eran|fueron|sino|(?:it\s+|they\s+)?(?:is|was|were|are)|it['’]?s)`;
const PRIMERO_NO = new RegExp(String.raw`${INICIO}${NO_ERA}\s+(?:(?:el|la|los|las|en|the|in|on)\s+)*((?:[^,;.]|[.,](?=\d)){1,40}?)\s*(?:[,;.]\s*(?:(?:pero|sino(?:\s+que)?|but)\s+)?|\s+(?:(?:pero|but)\s+)?)${ES}\s+(?:(?:el|la|los|las|en|the|in|on)\s+)*((?:[^,;]|,(?=\d)){1,60}?)\s*[.!]*\s*$`, "iu");
const DESPUES_NO = new RegExp(String.raw`${INICIO}${ES}\s+(?:(?:el|la|los|las|en|the|in|on)\s+)*((?:[^,;.]|[.,](?=\d)){1,60}?)\s*[,;]?\s+(?:y\s+|and\s+)?(?:no|not)\s+(?:(?:el|la|los|las|en|the|in|on)\s+)*((?:[^,;.]|[.,](?=\d)){1,40}?)\s*[.!]*\s*$`, "iu");
const CAMBIE = /^\s*(?:(?:por\s+favor|please|mejor|no|y|and|can\s+you|puede)[\s,]+)*(?:cambi\p{L}*|reemplac\p{L}*|sustituy\p{L}*|change|replace)\s+(?:(?:lo\s+de|donde\s+dice|where\s+it\s+says)\s+)?(?:(?:el|la|los|las|the)\s+)?["“]?(.{2,60}?)["”]?\s+(?:por|a|to|with|for)\s+["“]?(.{1,80}?)["”]?\s*[.!]*\s*$/iu;
/** «Change last day to January 29»: the name of the fact, not something written in it. */
const CAMPO = /^(?:mi |my |su |del? )?(?:(?:ultimo |last )?(?:dia|day)|fechas?|dates?|anos|years|nombre|name|precios?|prices?|puesto|position|empresa|company|lugar|place|client[ea]|client|customer|telefono|phone|correo|e ?-?mail|idiomas?|languages?|asunto|subject|cantidad|quantity|iva|tax|vat|total|titulo|title)$/;
/** «No era octubre, fue noviembre», «it was 4, not 3», «cambie bodeguero por chofer»: what was there and what goes instead. */
export function enVezDe(texto: string): { era: string; es: string } | null {
  const a = PRIMERO_NO.exec(texto); if (a) return { era: a[1].trim(), es: a[2].trim() };
  const b = DESPUES_NO.exec(texto); if (b) return { era: b[2].trim(), es: b[1].trim() };
  const c = CAMBIE.exec(texto); return c && !CAMPO.test(plano(c[1])) && !/^(?:it|that|this|them|lo|la|los|las|eso|esto)$/i.test(c[1].trim()) ? { era: c[1].trim(), es: c[2].trim() } : null;
}
const LETRA = String.raw`\p{L}\p{N}`;
/** `era` for `es` inside a value: the whole of it, or those words. null = it is not there. */
export function reemplazo(valor: string, era: string, es: string): string | null {
  if (plano(valor) === plano(era)) return mayuscula(es);
  // «No es intermedio, es básico el francés»: what they talk about is already written.
  const sobre = /^(.+?)\s+(?:el|la|los|las|the)\s+(\p{L}{3,})$/iu.exec(es); if (sobre && !plano(era).includes(plano(sobre[2])) && plano(valor).split(/[^a-z]+/).includes(plano(sobre[2]))) es = sobre[1];
  // «No fueron dos accidentes, fueron tres», «no eran 3, eran 5 años»: the noun is said once.
  const N = String.raw`(\d{1,4}|un[oa]?|dos|tres|cuatro|cinco|seis|siete|ocho|nueve|diez|two|three|four|five|six|seven|eight|nine|ten|one)`, ce = new RegExp(`^${N}(\\s+\\p{L}.*)?$`, "iu").exec(era), cs = new RegExp(`^${N}(\\s+\\p{L}.*)?$`, "iu").exec(es);
  if (ce && cs && !ce[2] !== !cs[2]) return ce[2] ? reemplazo(valor, era, es + ce[2]) : reemplazo(valor, era + cs[2], es);
  // The same length letter by letter: found without accents, replaced in the original.
  const liso = [...valor.normalize("NFC")].map((c) => c.normalize("NFD")[0]!.toLowerCase()).join(""), busca = plano(era).replace(/[.*+?^${}()|[\]\\]/g, "\\$&"), m = new RegExp(`(?<![${LETRA}])${busca}(?![${LETRA}])`, "u").exec(liso);
  if (!m) return null; const v = valor.normalize("NFC"); return `${v.slice(0, m.index)}${m.index ? es : mayuscula(es)}${v.slice(m.index + m[0].length)}`;
}
