import { CORREO, mayuscula, plano, sinPunto } from "./_comun";
import { esRegalo, regaladas, sinRegalo, unidadesRegaladas, vaGratis } from "./de-quien";
import type { Adelanto } from "./condiciones";
import type { ToolContext } from "@/lib/asistente/types";
import { montosEn, numeroCR, parseMonto, parseRenglones } from "@/lib/asistente/tools/negocio/_comun";
import { DOLARES, MIN_DETALLE, TELEFONO, juntarMonto, numerosEnteros, paraElMotor, promptCotizacion, validarCotizacion } from "@/lib/quote-ai";
import { QUOTE_MAX_DESCRIPTION, type QuoteTaxMode } from "@/lib/quotes";

/**
 * LEER EL TRABAJO DE UNA COTIZACIÓN: líneas, precios, IVA, contacto y vigencia.
 * Los montos y las cantidades los lee el motor de siempre, nunca el modelo: una
 * línea sin precio queda sin precio (null) y se pregunta. Puro.
 */
export type LineaC = { descripcion: string; cantidad: number; precio: number | null; /** An amount said for several units, not clear if each or in total: it is asked. */ duda?: number };
export const PRECIO_MAX = 222_222_222;

const IVA_RE = /(?:\b(?:m[aá]s|con|sin|incluye[n]?|lleva[n]?|plus|with|without|no)|\+)\s*(?:el\s+|incluir\s+(?:el\s+)?)?(?:iva|impuestos?|tax(?:es)?|vat)\b(?:\s+(?:incluid[oa]s?|aparte|included))?|\b(?:iva|impuestos?|tax(?:es)?|vat)\s+(?:incluid[oa]s?|aparte|included|extra)\b|\bexent[oa]s?(?:\s+de\s+iva)?\b|\btax[ -]exempt\b/gi;
export const DIAS_RE = /\b(?:v[aá]lid[ao]?|vigencia|vigente|valga|vale|vence|valid)\b[^,.;\d]{0,25}(\d{1,2})\s*(?:d[ií]as|days)\b/i;
const SEMANAS: Record<string, number> = { a: 1, one: 1, una: 1, two: 2, dos: 2, three: 3, tres: 3, four: 4, cuatro: 4 };
/** «Valid for two weeks», «vigencia de 1 semana»: how long it is valid, in days. */
export const enDias = (t: string) => t.replace(/\b((?:v[aá]lid[ao]?|vigencia|vigente|valga|vale|valid)\b[^,.;\d]{0,20}?)(?<!\p{L})(a|one|una|two|dos|three|tres|four|cuatro|\d)\s+(?:weeks?|semanas?)\b/giu, (_x, antes: string, n: string) => `${antes}${(SEMANAS[n.toLowerCase()] ?? Number(n)) * 7} ${/valid\b/i.test(antes) ? "days" : "días"}`);
export const CADA_RE = /\b(?:cada\s+un[oa]|cada|c\/u|por\s+unidad|la\s+unidad|unitario|each|apiece|per unit)\b/i;
const HAY_TRABAJO = /\p{L}{3,}/u;
const NO_ES_TRABAJO = /\b(garant[ií]a|plazo|adelanto|warranty|deposit)\b/i;
const SIN_NOMBRE = /^(Otro|Otro trabajo|Trabajo)$/;

const TRIBUTO = String.raw`(?:iva|impuestos?|tax(?:es)?|vat)`, SIN_NEGAR = String.raw`(?:(?!no |not |[a-z]+nt |nunca |sin |mas |menos |plus |aparte|extra|excepto |except |but |pero |without |excluding |y |and )[a-z]+ )`;
const NO_ANTES = String.raw`(?<!\b(?:no|sin|not|nt|without|never|dont|doesnt)(?: [a-z]+){0,3} )`, VA = String.raw`(?:inclu(?:id[oa]s?|ded|sive)|(?:a)?dentro|(?:already )?in (?:the|that|those|these|my|it))\b`;
const IVA_DENTRO = new RegExp([
  String.raw`${NO_ANTES}\b${TRIBUTO} ${SIN_NEGAR}{0,4}${VA}`,
  // «IVA…, it's included»: and nothing else named as what is included.
  String.raw`\b${TRIBUTO} ?${SIN_NEGAR}{0,3}(?:[a-z]+)?[,.;:]? (?:(?:porque|pues|que|because|since|as|si) )?(?:ya |(?:it|that) (?:is |already )|its |thats |they are |va |van |esta |estan |viene )+(?:already |ya )?${VA}(?! (?:el|la|los|las|the|en el|un|una) (?!precio|price|total|monto))`,
  String.raw`\b${TRIBUTO}[, ]+(?:porque )?ya (?:esta|va|viene)n?(?= *(?:$|[.,;]))`,
  String.raw`${NO_ANTES}\binclu(?:ye|yen|id[oa]s?|des|ded|sive) ${SIN_NEGAR}{0,3}${TRIBUTO}\b`,
  String.raw`\bcon todo (?:y|e) (?:el )?${TRIBUTO}\b`, String.raw`${NO_ANTES}\bya con (?:el )?${TRIBUTO}\b`, String.raw`${NO_ANTES}\b(?:has|have|con) (?:the |el )?${TRIBUTO} (?:in it|adentro|dentro)\b`,
].join("|"));
export function ivaDicho(texto: string): QuoteTaxMode | null {
  const t = plano(texto).replace(/['’]/g, "");
  // First what is denied: «no le cobro el IVA» has none, «no incluye el IVA» has it on top.
  if (/\b(?:no (?:lo |los )?inclu\w*|not includ\w*|(?:do|does|did)(?:nt| not) inclu\w*|sin incluir|excluding) (?:el |los |the )?(?:iva|impuestos?|tax(?:es)?|vat)\b|\b(?:iva|impuestos?|tax(?:es)?|vat) (?:(?:is|are|va|esta|estan|has|have) )*(?:no|not|isnt|arent|hasnt|havent) (?:(?:esta|estan|va|van|viene|vienen|been) )*inclu\w*|\b(?:no viene con|sin|without) (?:el |the )?(?:iva|impuestos?|tax(?:es)?|vat) inclu\w*/.test(t)) return "mas_iva";
  // «No le sume el IVA porque ya va incluido», «no IVA line, it's included»: it is in the prices, whatever they ask not to add or show.
  if (IVA_DENTRO.test(t)) return "incluido";
  if (/\b(?:no|dont|do not|never|nunca) (?:(?:le|les|se|lo|voy a|estoy|am|going to) )*(?:cobr|llev|tien|pong|agreg|sum|anad|charg|add)\w* (?:el |los |ningun |the |any )?(?:iva|impuestos?|tax(?:es)?|vat)\b|\b(?:iva|tax|vat) no$/.test(t)) return "exento";
  if (/\bya (?:trae\w*|llev\w*|tien\w*|van? con) (?:el )?(?:iva|impuestos?)\b/.test(t)) return "incluido";
  if (/\b(?:iva|impuestos?|tax(?:es)?|vat) (?:(?:va|es|se|lo|is|por|goes) )*(?:aparte|extra|suma\w*|cobr\w*|on top|separad[oa]|por separado|separate(?:ly)?)\b/.test(t)) return "mas_iva";
  if (/\b(exent\w*|sin iva|sin impuestos?|no (llevan?|cobro|tienen?) (iva|impuestos?)|no tax|without tax|tax exempt|no vat)\b/.test(t)) return "exento";
  if (/\b(?:pong|agreg|sum|anad|cobr|inclu|add|charge)\w*\b[^,;]{0,12}\b13\b[^,;]{0,8}\b(?:iva|impuestos?|tax|vat)\b/.test(t)) return "mas_iva";
  if (/((\b(mas|plus) |\+ ?)(el )?(iva|impuestos?|tax|vat)\b|\biva aparte\b|\bsin incluir (el )?iva\b|\btax extra\b|\b(sum|agreg|pong|cobr|add)\w* (el |the |on )?(iva|tax|vat)\b)/.test(t)) return "mas_iva";
  // «Con IVA» alone says neither: it is asked.
  if (/\b(iva|impuestos?|tax|vat) (ya )?(esta )?(incluid[oa]s?|included)\b|\b(incluyen?|include) (el )?(iva|tax|vat)\b/.test(t)) return "incluido";
  return null;
}
export const telefonoEn = (texto: string) => { const m = TELEFONO.exec(texto); return m ? m[1] + m[2] : ""; };
export const correoEn = (texto: string) => CORREO.exec(texto)?.[0].toLowerCase() ?? "";
export const enDolares = (t: string) => t.search(DOLARES) >= 0;

export const DESCUENTO = /\b(?:descuento|rebaja|discount|(?:les?|se l[oa]) (?:rebaj|descuent|descont)\w*|(?:rebaj|descont)ar(?:les?|sel[oa]))\b/i;
const CON_DESCUENTO = /(?:[,;]\s*|\s+)?(?:(?:con|menos|y|with|and|less)\s+)?(?:un\s+|a\s+)?(?:\d[\d.,]*\s*(?:%|por ciento|percent)?\s*(?:mil\s+)?(?:de\s+)?)?\b(?:descuento|rebaja|discount)\b(?:\s+(?:de|del|of)\s+(?:₡\s*)?\d[\d.,]*\s*(?:%|por ciento|percent|mil|colones)?)?/gi;
/** «Para enviarle a un cliente gringo en dólares», «to a homeowner», «my client,»: for whom, with no name yet. It is not the work. */
const CLIENTE_SIN_NOMBRE = /(?:^|(?<=[\s,]))(?:(?:para|pa|to|for)\s+)?(?:(?:enviar|mandar|pasar|dar|send|give)(?:le|sela|selo)?\s+)?(?:(?:a|to|for|para|pa)\s+)?(?:una?|mi|my|an?|the)\s+(?:client[ea]|client|customer|homeowner)(?!\s+(?:service|support))(?:\s+(?:gring[oa]|m[ií][oa]|nuev[oa]|extranjer[oa]))?(?:\s+(?:en|in)\s+(?:d[oó]lares|dollars|colones))?(?![\p{L}])/giu;
/** Lo que es del cliente, del IVA o de la vigencia no es parte del trabajo. */
const UNIDADES: Record<string, number> = { dos: 2, tres: 3, cuatro: 4, cinco: 5, seis: 6, siete: 7, ocho: 8, nueve: 9, diez: 10, quince: 15, veinte: 20 };
/** «Shuttle, $95 one way, $170 round trip»: every amount goes with what comes after it, not with what was before. */
function montoAntes(t: string): string {
  const MONTO = /(^|[,;:])\s*(₡\s*\d[\d.,]*\d|\d{1,3}\s*mil(?!\p{L}))\s+(?!(?:each|cada|c\/u|per|por|an?|la|el|los|las|en|m[aá]s|plus|total|colones|flat|y|and|for|mil|o|or|sin|con|with|si|if|hasta)(?!\p{L}))(\p{L}[^,;:₡\d]{2,60}?)\s*(?=$|[,;])/giu;
  const n = [...t.matchAll(MONTO)].length; return n >= 2 && n === montosEn(t).length ? t.replace(MONTO, "$1 $3 $2") : t;
}
export function soloTrabajo(texto0: string, cliente = ""): string {
  // «Translation of 14 pages at $18 a page», «traducción de 14 páginas a 5 mil la página»: fourteen of them.
  let texto = juntarMonto(numerosEnteros(texto0)).replace(/(?<!\p{L})cobr(?:o|a|an|amos)\s+(?=\d{2,3}\s+colones\s+(?:el|la|por|cada)\s)/giu, "a ").replace(/(?:(\p{L}{3,})\s+(of|de)\s+)?(?<![\d.,])(\d{1,4})\s+(\p{L}{3,}?)(e?s)\s+(?:a|at|for|por)\s+([$₡]?\s*\d+(?:[.,]\d+)*(?:\s*mil)?)(?:\s+colones)?\s*(?:\/|\s(?:an?|per|each|la|el|por|cada)\s)\s*(\p{L}{3,})(?!\p{L})/giu, (x, que: string | undefined, de: string, n: string, cosa: string, fin: string, monto: string, una: string) => (plano(una) === plano(cosa) || plano(una) === plano(`${cosa}e`) ? `${n} ${cosa}${fin}${que ? ` ${de} ${que.toLowerCase()}` : ""} a ${monto} cada uno` : x));
  // «Llantas delanteras, dos a 42 mil cada una»: how many, said in a word before the price.
  texto = texto.replace(/^\s*(\p{L}[\p{L} ]{2,60}?)\s+(dos|tres|cuatro|cinco|seis|siete|ocho|nueve|diez|\d{1,3})\s+(?=a\s+₡?\s*\d+(?:[.,]\d+)*(?:\s*mil)?(?:\s+colones)?\s+cada\s+un[oa](?!\p{L}))/iu, (x, que: string, n: string) => (/(?:^|\s)(?:cuarto|piso|casa|apartamento|local|n[uú]mero|son|de|x|a|y)$/i.test(que) || /^\d/.test(que) ? x : `${UNIDADES[n.toLowerCase()] ?? n} ${que} `));
  // «AC maintenance 25,000 per unit and there are 3 units», «remote control 2 at 15 thousand each»: how many, said after.
  const contadas = texto.replace(/^(\p{L}[^\d,;]{2,60}?)\s+((?:(?:a|at)\s+)?[₡$]?\s*\d+(?:[.,]\d+)*(?:\s*(?:mil|thousand))?(?:\s+colones)?\s+(?:per unit|each|apiece|cada\s+un[oa]|por unidad))\s*(?:,|\s(?:and|y))?\s+(?:there\s+are|son|hay)\s+(\d{1,3})(?:\s+\p{L}+)?\s*$/iu, (_x, que: string, monto: string, n: string) => `${n} ${que} ${/^(?:a|at)\s/i.test(monto) ? monto : `a ${monto}`}`)
    .replace(/(^|[,;]|\d(?:\s*(?:mil|thousand)(?!\p{L}))?(?:\s+colones)?)\s+(\p{L}[\p{L} ]{2,60}?)\s+(\d{1,3})\s+(?=(?:a|at)\s+[₡$]?\s*\d+(?:[.,]\d+)*(?:\s*(?:mil|thousand))?(?:\s+colones)?\s+(?:each|apiece|cada\s+un[oa])(?!\p{L}))/giu, (x, antes: string, que: string, n: string) => (/\b(?:room|floor|bay|unit|apartment|number|cuarto|piso|casa|apartamento|local|n[uú]mero|son|de|x)$/i.test(que) || /^(?:y|and)$/i.test(que) ? x : `${antes}${antes && antes !== "," && antes !== ";" ? "," : ""} ${n} ${que} `));
  texto = contadas;
  // «3 llantas a 45 mil»: each one.
  const cada = texto.replace(/((?:^|[,;\s])(?:\d{1,3}|dos|tres|cuatro|cinco|seis|siete|ocho|nueve|diez)\s+(?!mil\b)\p{L}{3,}s\b(?:\s+(?!a\b|y\b|por\b|en\b)\p{L}+){0,3}\s+a\s+₡?\s*\d+(?:[.,]\d+)*(?:\s*mil\b)?)(?![.,]?\d|\s*(?:mil|colones|cada|c\/u|por|l[ao]s?\s|el\s|en\s+total|total|juntos|juntas|todos|todas|each|\d))/giu, "$1 cada uno");
  // «3 rótulos de 45 mil», «2 lonas de 28 mil quinientos»: each one too.
  const cadaUno = cada.replace(/((?:^|[,;\s])(?:\d{1,3}|dos|tres|cuatro|cinco|seis)\s+(?!mil\b)\p{L}{3,}s(?:\s+(?!a\b|y\b|por\b|en\b|de\b)\p{L}+){0,2})\s+de\s+(₡?\s*(?:\d{1,3}\s*mil(?:\s+(?:\d{3}|(?:dos|tres|cuatro|seis|sete|ocho|nove)cientos|quinientos))?|\d{1,3}[.,]\d{3}|\d{4,6}))(?!\s*(?:\d|mil|cada|c\/u|litros|metros|kilos|personas))(?![\p{L}\d])/giu, "$1 a $2 cada uno").replace(CLIENTE_SIN_NOMBRE, " ");
  let t = ` ${cadaUno} `.replace(/\b(?:whats?app|tel[eé]fono|tel|celular|cel|correo|email|e-mail|phone)\b(?:\s+(?:es|is))?\s*[:.]?\s*(?=\+?[\d(]|[^\s@,;]+@)/gi, " ").replace(CORREO, " ").replace(DIAS_RE, " ").replace(IVA_RE, " ").replace(CON_DESCUENTO, " ")
    // «Paint 2 rooms for $300»: dollars are asked again in colones, and the «for» is not part of the work.
    .replace(/\s+(?:for|at|por|a|en|de)\s+(?=(?:US)?\$\s*\d)/gi, " ");
  if (cliente) t = t.replace(new RegExp(String.raw`(?:,\s*)?(?:para|pa|for|cliente:?|client:?|a nombre de|al?)\s+(?:(?:el|la|the)\s+)?(?:(?:se[ñn]ora?|client[ea]|doctora?|client|customer)\s+)?${cliente.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}`, "gi"), " ");
  // «Son 5 ventanas», «it's 3 rooms»: the work is what comes after.
  t = t.replace(new RegExp(String.raw`^\s*(?:(?:bueno|vea|so|well|ok)[\s,]+)*(?:son|ser[ií]an|it['’]?s|it\s+is|they\s+are|they['’]?re|there\s+are)\s+(?=(?:\d{1,3}|${Object.keys(UNIDADES).join("|")}|two|three|four|five|six|seven|eight|nine|ten)\s+(?!mil(?!\p{L})|thousand|hundred|colones)\p{L}{3})`, "iu"), " ");
  // «A dos mil quinientos el metro»: one amount.
  t = t.replace(/(?<!\p{L})(dos|tres|cuatro|cinco|seis|siete|ocho|nueve|diez|quince|veinte)\s+mil\s+(?=(?:ciento?|(?:dos|tres|cuatro|seis|sete|ocho|nove)cientos|quinientos)(?!\p{L}))/giu, (_, n: string) => `${UNIDADES[n.toLowerCase()]} mil `)
    .replace(/([\d]|\bmil)\s+(?:en\s+)?total\s+(?=(?:y|and)\s)/gi, "$1 ").replace(/([,;])\s*(?:and|y|plus|m[aá]s)\s+(?=[\p{L}₡\d])/giu, "$1 ").replace(/^\s*(?:please|porfa\w*|pls)\s*[:,]\s*/i, "").replace(/(\d)\s+plus\s+(?=\p{L})/giu, "$1, ");
  t = montoAntes(t);
  // «15.000 la hora por 5 horas», «$30/hour for 5 hours»: five hours, never one.
  t = t.replace(/(₡?\s*\d[\d.,]*(?:\s*mil\b)?)(?:\s+colones)?(?:\s*\/\s*|\s+(?:la|el|por|per|an?|each|cada)\s+)(hora|d[ií]a|hour|day)\b\s*(?:,|x|por|for)?\s*(\d{1,3})\s+(horas|d[ií]as|hours|days)\b/giu, (todo, monto, una, n, muchas) => una.slice(0, 2).toLowerCase() === muchas.slice(0, 2).toLowerCase() ? ` ${n} ${muchas} a ${monto.trim()} cada uno` : todo)
    .replace(/(\d)\s*\/\s*(?=(?:hora|d[ií]a|hour|day|visita|visit)\b)/gi, "$1 por ");
  // «15 thousand each and labor 40,000»: la «and» que sigue a un monto separa líneas.
  t = t.replace(/(\d|\bmil|\bthousand|\beach|\bcolones)\s+and\s+/gi, "$1 y ").replace(/(?<=\p{L})\s+and\s+(?=₡?\s*\d)/giu, " y ").replace(/\s+(?:at|for|is|es)\s+(?=[₡\d])/gi, " a ").replace(/(₡\d+|\d{4,}|\bmil)\s+for\s+(?=\p{L})/giu, "$1 por ");
  // «200 metros de zacate a 1500 el metro», «tarjetas 100 unidades a 150»: el precio es de cada uno.
  t = t.replace(/(\d|\bmil)\s+(?:colones\s+)?(?:el|la|por|per|an?)\s+(?:metro(?:\s+(?:cuadrado|lineal))?|m2|m²|kilo|hora|d[ií]a|pieza|litro|saco|meter|hour|day|piece)\b/gi, "$1 cada uno")
    .replace(/(cada un[oa])\s+(?:and\s+)?(?:plus|m[aá]s)\s+(?!(?:el\s+)?(?:iva|impuestos?|tax|vat))(?=\p{L})/giu, "$1, ")
    .replace(/(\p{L}{3,})\s+(\d+)\s+(?:unidades|units)\b/giu, "$2 $1").replace(/\ba\s+(\d{3})(?=\s+(?:cada|c\/u|each))/gi, "a ₡$1");
  return sinPunto(paraElMotor(t.replace(/\s+([,.;])/g, "$1").replace(/([,;])\s*(?=[,;])/g, "")).replace(/^\s*(?:de|por|for|of)\s+/i, ""));
}
export const montosDe = (texto: string) => montosEn(paraElMotor(texto)).map((m) => m.value);

function sinMontos(texto: string): LineaC[] {
  return texto.split(/[;\n,]+/).map((x) => mayuscula(sinPunto(x.replace(/^\s*(?:y|and)\s+/i, "")))).filter((x) => HAY_TRABAJO.test(x) && !NO_ES_TRABAJO.test(x) && !(ivaDicho(x) && x.split(/\s+/).length <= 5))
    .map((x) => ({ descripcion: x.slice(0, QUOTE_MAX_DESCRIPTION), cantidad: 1, precio: null }));
}
/** «Instalación gratis» has its price: zero. */
const conRegalos = (l: LineaC[], texto: string): LineaC[] => { const da = regaladas(l.map((x) => x.descripcion), [texto]); return l.map((x, i) => (da[i] && x.precio === null ? { ...x, descripcion: mayuscula(sinRegalo(x.descripcion)), precio: 0 } : x)); };
/** Las líneas de un texto, sin modelo. `claro` = se entendió todo. */
/** «Hosting $12 a month for a year», «6 mil al mes por 6 meses»: the amount is of each month, and the months are its quantity (ronda 134). */
const POR_MES = /((?:[₡$]\s*)?\d[\d.,]*(?:\s*(?:mil|thousand|k)\b)?(?:\s*colones)?)\s+(?:al mes|por mes|mensual(?:es)?|a month|per month|monthly|each month)\s+(?:por|durante|for)\s+(un a[nñ]o|a year|one year|\d{1,2}\s+(?:meses|months))\b/gi;
/** «85 m2 a 3500», «40 metros a 7 mil la mano de obra»: a price of each metre, however the sentence goes on. A large amount with no «el metro» may be the whole job. */
const POR_METRO = /(\d{1,4})\s*(m2|m²|mts?2?|metros?(?:\s+(?:cuadrados|lineales))?|square meters?|sqm)(?![\p{L}\d])\s+(?:a|at)\s+((?:[₡$]\s*)?\d[\d.,]*(?:\s*(?:mil|thousand|k)\b)?)(\s*(?:colones\s*)?(?:el|por|cada|per|a)\s+(?:metro|m2|m²|meter))?/giu;
export function lineasDichas(texto: string, cliente = ""): { lineas: LineaC[]; claro: boolean } {
  const porMes: { monto: number; meses: number; dicho: string }[] = [];
  texto = texto.replace(POR_MES, (_, m: string, cuanto: string) => { const monto = montosDe(m)[0] ?? Number(m.replace(/[^\d]/g, "")), en = /month|year/i.test(cuanto); if (monto) porMes.push({ monto, meses: parseInt(cuanto, 10) || 12, dicho: en ? "months" : "meses" }); return m; });
  const porMetro = [...texto.matchAll(POR_METRO)].map((x) => ({ cuantos: Number(x[1]), medida: x[2], monto: montosDe(x[3])[0] ?? Number(x[3].replace(/[^\d]/g, "")), dicho: !!x[4] })).filter((x) => x.cuantos > 1 && x.monto && (x.dicho || x.monto <= 20_000));
  const base = soloTrabajo(texto, cliente).replace(/^(?:para|pa|a|for)\s+(?:una?|el|la|an?|mi|my|the)\s+(?:client[ea]|client|customer)\s*[:,.]?\s*/i, "");
  if (!base) return { lineas: [], claro: true };
  const montos = montosEn(base);
  if (!montos.length) { const l = conRegalos(sinMontos(base), texto); return { lineas: l, claro: l.length < 2 && base.length < 60 }; }
  const motor = parseRenglones(base);
  const cola = base.slice(montos.at(-1)!.end).replace(CADA_RE, " ");
  // «135 mil por los 3 cuartos»: la cola ya es la descripción de esa línea.
  const sueltas = /^\s*(?:[,;\n]|(?:y|and)\s)/i.test(cola) ? sinMontos(cola) : [];
  const todas = [...motor.map((m) => ({ descripcion: m.description.replace(/\s*:\s*(metros?|m2|horas?|unidades|units|hours)$/i, ", $1").slice(0, QUOTE_MAX_DESCRIPTION), cantidad: m.quantity, precio: Math.min(PRECIO_MAX, m.unit_price) })), ...sueltas], lineas = conRegalos(todas, texto);
  for (const x of porMes) { const l = lineas.find((y) => y.precio === x.monto && y.cantidad === 1); if (l) { l.cantidad = x.meses; l.descripcion = `${l.descripcion} (${x.dicho})`.slice(0, QUOTE_MAX_DESCRIPTION); } }
  for (const x of porMetro) { const l = lineas.find((y) => y.precio === x.monto && y.cantidad === 1); if (l) { l.cantidad = x.cuantos; l.descripcion = `${l.descripcion.replace(new RegExp(`\\s*[,:]?\\s*(?:de\\s+)?\\b${x.cuantos}\\s*${x.medida}(?![\\p{L}\\d])`, "iu"), "").trim() || "Trabajo"} (${x.medida})`.slice(0, QUOTE_MAX_DESCRIPTION); } }
  return { lineas, claro: lineas.every((l) => l.descripcion.length <= 60 && !/[,;]/.test(l.descripcion) && !SIN_NOMBRE.test(l.descripcion)) };
}
export async function leerLineas(texto: string, cliente: string, ctx: Pick<ToolContext, "ia">): Promise<LineaC[]> {
  const solo = lineasDichas(texto, cliente);
  if (!solo.claro && ctx.ia && texto.trim().length >= MIN_DETALLE) {
    const r = await ctx.ia(promptCotizacion(texto), 1200, (j) => validarCotizacion(j, texto)).catch(() => null);
    // Un monto que el modelo dejó por fuera es peor que una descripción larga: ahí manda el motor.
    if (r && !r.sinUbicar.length) return conRegalos(r.rows.map((x) => ({ descripcion: x.description.slice(0, QUOTE_MAX_DESCRIPTION), cantidad: Number(x.quantity) || 1, precio: x.unit_price === "" ? null : Number(x.unit_price) })), texto);
  }
  // An amount without a name, next to works that have one, stays: dropping it would make a total that is not what they said.
  const conNombre = solo.lineas.filter((l) => !SIN_NOMBRE.test(l.descripcion));
  return conNombre.length ? solo.lineas : conNombre;
}

const TIEMPOS = String.raw`(?:semanas|meses|visitas|d[ií]as|horas|veces|sesiones|unidades|weeks|months|visits|days|hours|times|sessions|units)`;
/**
 * «$40, 8 weeks, plus one filter for $125»: an amount, how many, and other works after it, in one line. The amount can be for each week or for
 * all of them, so it is asked (`duda`); each of the others has its own price or nothing is taken. `de`: the work whose price was asked. [] = no work was said.
 */
export function montoYCuantos(texto: string, de: string): LineaC[] | null {
  const trozos = texto.trim().split(/\s*[,;]\s+(?:(?:y|and|plus|m[aá]s|tambi[eé]n|also)\s+)?|\s+(?:plus|m[aá]s)\s+(?!(?:el\s+)?(?:iva|tax|vat))/i).map((x) => x.trim()).filter(Boolean);
  const monto = /^(?:(?:son|es|serían|it['’]?s|a|at)\s+)?(₡?\s*\d[\d.,]*(?:\s*(?:mil|thousand))?(?:\s*colones)?)$/i, cuantos = new RegExp(String.raw`^(?:(?:por|for|son|x)\s+)?(\d{1,3})\s+(${TIEMPOS})(?:\s+(?:de|of)\s+(\p{L}[^\d]{2,70}))?$`, "iu");
  const [a0, b, ...mas] = trozos, uno = a0 && b && new RegExp(`^\\d{1,3}\\s+${TIEMPOS}$`, "iu").test(b) && !monto.test(a0) ? lineasDichas(a0).lineas : [];
  // «Cortar zacate 15 mil, 4 visitas»: the work, its amount and how many.
  const suyo = uno.length === 1 && uno[0].precio && uno[0].cantidad === 1 && !SIN_NOMBRE.test(uno[0].descripcion) ? uno[0] : null, a = suyo ? `₡${suyo.precio}` : a0;
  // «Window cleaning, 18 mil each, 12 windows»: the price of each one was said, and how many.
  const deCada = trozos.length <= 3 && /^(\d{1,3})\s+(\p{L}{3,}(?:\s+\p{L}{3,})?)$/u.exec(trozos.at(-1)!), antes = deCada ? lineasDichas(trozos.slice(0, -1).join(", ")).lineas : [];
  if (deCada && Number(deCada[1]) > 1 && CADA_RE.test(trozos.at(-2) ?? "") && antes.length === 1 && antes[0].precio && antes[0].cantidad === 1 && !SIN_NOMBRE.test(antes[0].descripcion) && !new RegExp(`^(?:mil|thousand|colones|d[ií]as|days)`, "i").test(deCada[2])) return [{ ...antes[0], cantidad: Number(deCada[1]), descripcion: plano(antes[0].descripcion).includes(plano(deCada[2]).replace(/s$/, "")) ? antes[0].descripcion : `${antes[0].descripcion} (${deCada[2].toLowerCase()})`.slice(0, QUOTE_MAX_DESCRIPTION) }];
  const m = monto.exec(a ?? "") ?? monto.exec(b ?? ""), n = cuantos.exec(b ?? "") ?? cuantos.exec(a ?? "");
  if (!m || !n) return null;
  const vale = montosDe(m[1]), trabajo = mayuscula(sinPunto(n[3] ?? suyo?.descripcion ?? de)), cantidad = Number(n[1]);
  if (vale.length !== 1 || !(vale[0] > 0) || cantidad < 2) return null;
  if (!trabajo) return [];
  const otras = mas.map((x) => lineasDichas(x).lineas);
  if (otras.some((l) => l.length !== 1 || !l[0].precio || SIN_NOMBRE.test(l[0].descripcion))) return null;
  return [{ descripcion: `${trabajo} (${n[2].toLowerCase()})`.slice(0, QUOTE_MAX_DESCRIPTION), cantidad, precio: null, duda: vale[0] }, ...otras.flat()];
}

const EN_INGLES: Record<string, number> = { two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10 };
/** «El transporte no lo cobre», where the price of the catering was asked: another work is named. */
const deOtro = (t: string, suya: string) => [...plano(t).matchAll(/\b(?:el|la|los|las|the) ([a-z]{4,})/g)].some((m) => !/^(?:casa|house|cuenta|trabajo|work|precio|price|costo|cost|total|primer\w*|first)$/.test(m[1]) && !plano(suya).includes(m[1].slice(0, 5)));
/**
 * La respuesta a «¿Cuánto cobra por…?», como texto corto que se guarda con la línea:
 * «15000», «3x15000» (tres, a ese precio cada una), «=45000» (por todas), «quitar» o «!motivo».
 */
export function precioDicho(texto: string, l: LineaC): string {
  const t = plano(texto);
  if (/^(quite|quitar|quitela|elimine|borre|remove|delete|scratch|drop)\b/.test(t)) return "quitar";
  if (enDolares(texto)) return "!dolares";
  const montos = montosDe(texto);
  if (montos.length > 1) return "!varios";
  const precio = !montos.length && vaGratis(texto) && !deOtro(texto, l.descripcion) || t === "0" ? 0 : montos[0] ?? parseMonto(paraElMotor(texto));
  if (precio === null) return "!falta";
  if (precio > 0 && precio < 100) return `!corto${precio}`;
  if (precio > PRECIO_MAX) return "!alto";
  if (l.cantidad !== 1) return /\b(en total|total|todo|todas?|todos)\b/.test(t) && !CADA_RE.test(texto) ? `=${precio}` : String(precio);
  // «Cambiar 3 tomas», «15 mil cada una»: son tres.
  const n = CADA_RE.test(texto) ? CUANTOS.exec(l.descripcion) : null, cantidad = n ? numeroCR(n[1]) ?? EN_INGLES[n[1].toLowerCase()] ?? 1 : 1;
  return cantidad > 1 ? `${cantidad}x${precio}` : String(precio);
}
/** Another price for a line that is there: each one, or for all of them, as it was said. */
export function conOtroPrecio(l: LineaC, texto: string, precio: number, cantidad: number | null): LineaC {
  if (cantidad) return { ...l, cantidad, precio };
  const p = precioDicho(texto, l);
  return (PRECIO_VALIDO.test(p) && p !== "quitar" ? conPrecio(l, p) : null) ?? { ...l, precio };
}
/** Another quantity. «3 bajantes» for one price: with 4 the price is not known, and it is asked. */
export function conOtraCantidad(l: LineaC, cantidad: number): LineaC {
  const enNombre = l.cantidad === 1 ? CUANTOS.exec(l.descripcion) : null;
  return enNombre ? { descripcion: l.descripcion.replace(enNombre[1], String(cantidad)), cantidad: 1, precio: null } : { ...l, cantidad };
}
const CUANTOS = /(?:^|\s)(\d{1,3}|dos|tres|cuatro|cinco|seis|siete|ocho|nueve|diez|two|three|four|five|six|seven|eight|nine|ten)\s+(?=\p{L}{3})/iu;
export const PRECIO_VALIDO = /^(?:quitar|=?\d{1,9}|\d{1,4}x\d{1,9})$/;
export function conPrecio(l: LineaC, dicho: string): LineaC | null {
  if (dicho === "quitar") return null;
  if (!PRECIO_VALIDO.test(dicho)) return l;
  // «Limpieza (semanas)», 8 of them, all together: «Limpieza (8 semanas)».
  const u = dicho.startsWith("=") ? / \((\p{L}+)\)$/u.exec(l.descripcion) : null;
  if (u) return { descripcion: `${l.descripcion.slice(0, u.index)} (${l.cantidad} ${u[1]})`, cantidad: 1, precio: Number(dicho.slice(1)) };
  if (dicho.startsWith("=")) return { descripcion: `${l.cantidad} ${l.descripcion.charAt(0).toLowerCase()}${l.descripcion.slice(1)}`.slice(0, QUOTE_MAX_DESCRIPTION), cantidad: 1, precio: Number(dicho.slice(1)) };
  const [a, b] = dicho.split("x");
  return b === undefined ? { descripcion: l.descripcion, cantidad: l.cantidad, precio: Number(a) } : { descripcion: mayuscula(sinPunto(l.descripcion.replace(CUANTOS, " ").replace(/\s+/g, " "))), cantidad: Number(a), precio: Number(b) };
}

/** «la segunda», «línea 2» o las palabras de la línea; -1 si no es clara. */
export function lineaNombrada(texto: string, lineas: LineaC[]): number {
  const t = plano(texto);
  const orden = [/\b(primera|first|(linea|line) 1)\b/, /\b(segunda|second|(linea|line) 2)\b/, /\b(tercera|third|(linea|line) 3)\b/, /\b(cuarta|fourth|(linea|line) 4)\b/].findIndex((r) => r.test(t));
  if (orden >= 0) return orden < lineas.length ? orden : -1;
  if (/\b(ultima|last)\b/.test(t)) return lineas.length - 1;
  const claves = (x: string) => new Set((plano(x).match(/[a-z]{4,}/g) ?? []).map((w) => w.slice(0, 5)));
  const dichas = claves(texto), puntos = lineas.map((l) => [...claves(l.descripcion)].filter((w) => dichas.has(w)).length), max = Math.max(0, ...puntos);
  return max > 0 && puntos.filter((p) => p === max).length === 1 ? puntos.indexOf(max) : -1;
}
/** «4 tomas a 18 mil cada una» → 4. */
export const cantidadDicha = (texto: string): number | null => {
  const n = CADA_RE.test(texto) ? /(?:^|\s)(\d{1,3})\s+(?!mil\b)\p{L}{3}/u.exec(texto)?.[1] : /\b(?:son|eran|ser[ií]an|cantidad(?: es| a)?|there are|there were|they are|it['’]?s|it is|quantity(?: is| to)?|make it)\s+(\d{1,4})\b(?!\s*(?:mil|d[ií]as|days))/i.exec(texto)?.[1];
  return n && Number(n) > 0 ? Number(n) : null;
};

export type Extras = { telefono: string; correo: string; dias: number; notas: string; /** Money paid ahead: its note is written with the total of the moment. */ adelanto?: Adelanto };
/** What the message says as a note or a condition («con garantía de 3 meses», «nota: el cliente pone los materiales»), and the rest. */
const NOTA_MARCADA = /(?:^|[,;.\n]|\s(?:y|and))\s*(?:con\s+|with\s+)?(?:una?\s+|a\s+)?(?:nota|note)\b\s*(?:que\s+diga|de\s+que|that\s+says)?\s*:?\s*(\S.{3,})$/iu;
const CONDICION = /(?:^|[,;.\n]|\s(?:y|and)(?=\s)|(?=\s(?:con|with)\s))\s*(?:(?:con|with)\s+)?((?:una?\s+|a\s+)?(?:garant[ií]a|warranty|adelanto|forma\s+de\s+pago|plazo\s+de|se\s+paga|pago\s+(?:contra|al|por|de|del)|payment)(?![\p{L}])[^,;.\n]*|(?:an?\s+)?\d{1,2}[\s-](?:meses|mes|a[ñn]os?|d[ií]as|months?|years?|days)\s+(?:de\s+|of\s+)?(?:garant[ií]a|warranty)(?![\p{L}]))/giu;
export function notaDicha(texto: string): { nota: string; resto: string } {
  const notas: string[] = [];
  let resto = texto.replace(NOTA_MARCADA, (_t, n: string) => { notas.push(n); return ""; });
  resto = resto.replace(CONDICION, (_t, n: string) => { notas.unshift(n); return " "; });
  return { nota: notas.map((n) => `${mayuscula(sinPunto(n.trim()))}.`).join("\n").slice(0, 1000), resto: resto.trim() };
}
export const SIN_EXTRAS: Extras = { telefono: "", correo: "", dias: 15, notas: "" };
const DIAS_SOLO = /^\D{0,14}(\d{1,2})\s*(?:d[ií]as|days)\W*$/i;
/** Contacto, vigencia y nota de un mensaje, encima de lo que ya había. */
export function extrasDe(texto: string, d: Extras = SIN_EXTRAS): Extras {
  const telefono = telefonoEn(texto), correo = correoEn(texto), dias = Number(DIAS_RE.exec(texto)?.[1] ?? DIAS_SOLO.exec(texto)?.[1] ?? 0);
  const resto = sinPunto(texto.replace(CORREO, " ").replace(TELEFONO, " ").replace(DIAS_RE, " ").replace(DIAS_SOLO, " ")
    .replace(/\b(?:(?:su|el|la|his|her|their|the)\s+)?(?:whats?app|tel[eé]fono|n[uú]mero|celular|correo|email|phone(?: number)?|number)\b(?:\s+(?:del cliente|es|is))*\s*:?/gi, " ")
    .replace(/^\s*(?:y\s+|and\s+)?(?:que\s+)?(?:una\s+|a\s+)?(?:nota|note)\b\s*(?:que\s+diga|that\s+says)?\s*:?\s*/i, "").replace(/\s+/g, " ").replace(/\s+([,.;])/g, "$1").replace(/([,;.])\s*(?=[,;.])/g, "").replace(/^\s*[,;.]?\s*(?:y|que|and)\s+/i, "").replace(/\s+(?:y|que|and)\s*$/i, ""));
  const nota = /\p{L}{4}/u.test(resto) ? `${mayuscula(resto)}.` : "";
  return { telefono: telefono || d.telefono, correo: correo || d.correo, dias: dias >= 1 && dias <= 90 ? dias : d.dias, ...(d.adelanto ? { adelanto: d.adelanto } : {}), notas: [d.notas, nota].filter(Boolean).join("\n").slice(0, 1000) };
}

const TROZOS = /(\s+(?=(?:the\s+)?first\s+(?:one|lesson|class|visit)(?!\p{L}))|\s*(?:[,;]|\.(?!\d))\s*|\s+(?:(?:y|and)\s+(?:aparte\s+|adem[aá]s\s+)?|pero\s+|but\s+|plus\s+|aparte\s+|adem[aá]s\s+)|\s+(?=(?:with|con)\s+(?:the|el|la)\s+(?:first|primer|[uú]ltim|last)))/iu;
const EL_ULTIMO = /\b(?:el|la|the|with the|con el|con la) (?:primer[oa]?|segund[oa]|tercer[oa]?|cuart[oa]|quint[oa]|ultim[oa]|first|second|third|fourth|fifth|last)\b/;
/**
 * «Cuatro aires a 25 mil y el cuarto se lo regalo y aparte una recarga de 30 mil»: the works, and which units of one of them go free.
 * null = no unit is given away, or it cannot be told of which work: nothing is taken from here.
 */
export function conUnidadesGratis(texto: string, cliente = ""): LineaC[] | null {
  const partes = texto.split(TROZOS).filter((_, i) => i % 2 === 0).map((x) => x.trim()).filter(Boolean);
  const regalos = partes.flatMap((x, i) => (esRegalo(x) && montosDe(x).length === 0 ? [i] : []));
  if (regalos.length !== 1 || !regalos[0]) return null;
  const i = regalos[0], antes = lineasDichas(partes.slice(0, i).join(", "), cliente).lineas, despues = i + 1 < partes.length ? lineasDichas(partes.slice(i + 1).join(", "), cliente).lineas : [];
  if (!antes.length || [...antes, ...despues].some((l) => !l.precio || SIN_NOMBRE.test(l.descripcion))) return null;
  const dicho = plano(partes[i]), orden = EL_ULTIMO.test(dicho);
  const u = unidadesRegaladas(orden ? "uno gratis" : partes[i], antes, orden ? -1 : lineaNombrada(partes[i], antes));
  if (!u) return null;
  return [...antes.flatMap((l, k) => (k === u.i ? [{ ...l, cantidad: l.cantidad - u.n }, { ...l, cantidad: u.n, precio: 0 }] : [l])), ...despues];
}
