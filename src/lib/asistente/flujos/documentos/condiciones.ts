import { juntarMonto, numerosEnteros } from "@/lib/quote-ai";
import { montosEn } from "@/lib/asistente/tools/negocio/_comun";
import { mayuscula, plano, sinPunto } from "./_comun";

/**
 * THE CONDITIONS OF A QUOTE (24-Dec-2026): money paid ahead, how it is paid, for how many days it is valid and the warranty. None of them
 * is a work, the price of one, the client or a change that could not be applied: they are cut out of the message and the rest is read as
 * always. Only what is written whole is cut; anything else stays where it was. Pure.
 */
export type Adelanto = { tipo: "parte" | "monto" | "recibido"; n: number; dolares: boolean; en: boolean; para: string; dicho: string };
export type Condiciones = { resto: string; adelanto?: Adelanto | null; dias?: number; notas: string[] };

const NUMERO: Record<string, number> = {
  un: 1, una: 1, uno: 1, dos: 2, tres: 3, cuatro: 4, cinco: 5, seis: 6, siete: 7, ocho: 8, nueve: 9, diez: 10, once: 11, doce: 12, quince: 15, veinte: 20, veinticinco: 25, treinta: 30, cuarenta: 40, cincuenta: 50, sesenta: 60, setenta: 70, ochenta: 80, noventa: 90,
  a: 1, one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10, eleven: 11, twelve: 12, fifteen: 15, twenty: 20, "twenty five": 25, thirty: 30, forty: 40, fifty: 50, sixty: 60, seventy: 70, eighty: 80, ninety: 90,
};
const PALABRA = Object.keys(NUMERO).sort((a, b) => b.length - a.length).join("|");
const N = String.raw`(?:\d{1,3}|(?:${PALABRA})(?!\p{L}))`;
const numero = (t: string) => NUMERO[t.toLowerCase()] ?? Number(t);

/** «Treinta por ciento», «forty percent», «fifty thousand»: the number in digits. */
const enCifras = (t: string) => juntarMonto(numerosEnteros(t.replace(/(?<!\p{L})cien\s+(?=mil(?!\p{L}))/giu, "100 "))).replace(new RegExp(String.raw`(?<!\p{L})(${PALABRA})(?=\s+(?:por ciento|percent|%|thousand))`, "giu"), (x) => String(numero(x)));

const MONTO = String.raw`(?:(?:US)?[$₡]\s*)?\d[\d.,]*(?:\s*(?:mil|thousand|k)(?!\p{L}))?(?:\s+(?:de\s+)?(?:colones|d[oó]lares|dollars|bucks))?`;
const PARTE = String.raw`(?:\d{1,2}\s*(?:%|por ciento|percent)|(?:(?:la|el)\s+)?mitad|half|50\s*\/\s*50)`;
const VALOR = String.raw`(?<v>${PARTE}|${MONTO})`;
const PALABRA_ADELANTO = String.raw`(?:adelanto|anticipo|deposit|down\s*payment)`;
const PARA = String.raw`(?<para>\s+(?:para\s+(?:apartar(?:\s+(?:la\s+)?(?:fecha|cita))?|reservar(?:\s+(?:la\s+)?(?:fecha|cita))?|empezar|iniciar|arrancar|pedir(?:l[oa]s)?|comprar\s+(?:los\s+)?materiales)|al\s+(?:empezar|iniciar)|antes\s+de\s+(?!(?:que|el|la|los|las)(?!\p{L}))\p{L}+(?:\s+(?:la|el|los|las)\s+\p{L}+)?|to\s+(?:book|hold|reserve)(?:\s+the\s+date)?|to\s+(?:start|begin|order)|before\s+(?:we|i)\s+start|when\s+we\s+start))`;
const DE_MAS = String.raw`(?:\s+(?:de\s+(?:adelanto|anticipo)|por\s+adelantado|adelantad[oa]s?|(?:as\s+(?:a\s+)?)?(?:down\s+)?deposit|up[\s-]?front|in\s+advance|de\s+se[ñn]al|down(?=\s*(?:$|[,.;]|and(?!\p{L})))))`;
const QUIEN = String.raw`(?:(?:(?:el\s+pago\s+es|se\s+paga|payment\s+is|(?:el|la)\s+(?:client[ea]|se[ñn]ora?)|they|he|she|the\s+client|i)\s+)?)`;
const DAR = String.raw`(?:(?:me|nos|se)\s+)?(?:(?:tiene[ns]?|debe[ns]?|hay)\s+(?:que\s+)?)?(?:dar(?:me|nos)?|da|dan|adelanta(?:r|n)?|paga(?:r|n)?|deposita(?:r|n)?|abona(?:r|n)?|pido|pide|piden|pedimos|(?:que\s+)?(?:me\s+|nos\s+)?(?:deposite[ns]?|d[eé]n?|adelante[n]?)|ocupo|necesito|cobro|cobra|pays?|need|needs|require[sd]?|ask(?:\s+for)?)`;
/** «Ella me va a dar de adelanto», «dan un adelanto», «de adelanto me deja»: the words around it, not a change left unapplied. */
const ME_DA = String.raw`(?:(?:(?:ella|[eé]l|ellos|(?:el|la)\s+(?:client[ea]|se[ñn]ora?))\s+)?(?:(?:me|nos)\s+(?:va[n]?\s+a\s+(?:dar|dejar)|da|dan|dio|dieron|deja|dejan|dej[oó])|dan|va[n]?\s+a\s+dar)\s+(?:de\s+)?)`;
const PAGADO = String.raw`(?:ya\s+(?:me\s+|nos\s+)?(?:dio|dieron|pag[oó]|pagaron|abon[oó]|abonaron|adelant[oó]|adelantaron|deposit[oó]|depositaron)|(?:(?:they|he|she)\s+)?(?:already\s+paid|paid\s+already|already\s+gave)(?:\s+me)?|(?:they|he|she)\s+(?:has\s+)?(?:paid|gave)(?:\s+me)?|ya\s+tengo)`;
/** Of one part only, not of the total: it is kept as they said it. */
const DE_UNA_PARTE = String.raw`(?<parte>\s+(?:de|of|for)\s+(?:(?:los?|las?|the)\s+)?(?:materiales?|mano\s+de\s+obra|labou{0,1}r|materials?|repuestos|equipos?|parts)(?!\p{L}))`;
const ANTES = String.raw`(?<![\p{L}\d])(?<!(?:\bno|\bsin|\bwithout|\bquite|\bremove)\s(?:(?:un|el|a|an|the)\s)?)(?:(?:y|and|con|with|pero|but|tambi[eé]n|also|m[aá]s|plus)\s+)?`;
/** «Adelanto en 2 pagos»: a count of payments or of days is not the amount. */
const FIN = String.raw`(?![\p{L}\d%])(?!\s*(?:pagos|cuotas|tractos|payments|installments|meses|months)(?!\p{L}))`;
const re = (s: string) => new RegExp(ANTES + s + FIN, "iu");
const ADELANTOS: [Adelanto["tipo"], RegExp][] = [
  ["recibido", re(String.raw`${QUIEN}${PAGADO}\s+(?:(?:un|a)\s+)?(?:${PALABRA_ADELANTO}\s+(?:de\s+|of\s+)?)?${VALOR}(?:${DE_MAS})?${DE_UNA_PARTE}?${PARA}?`)],
  ["monto", re(String.raw`(?:(?:pido|ocupo|necesito|i\s+need|i\s+require|need)\s+)?${ME_DA}?(?:(?:el|un|a|an|the)\s+)?${PALABRA_ADELANTO}(?:\s+inicial)?(?:\s*(?::|=)|\s+(?:de|del|of|es\s+de|es|is|son|a|to))?\s*${VALOR}(?:\s+(?:del\s+total|of\s+the\s+total|up[\s-]?front|in\s+advance|por\s+adelantado))?${DE_UNA_PARTE}?${PARA}?`)],
  ["monto", re(String.raw`(?:de\s+)?${PALABRA_ADELANTO}\s+${ME_DA}${VALOR}${DE_UNA_PARTE}?`)],
  ["monto", re(String.raw`${QUIEN}(?:${DAR}\s+(?:(?:el|un|a|an|the)\s+)?)?${VALOR}(?:${DE_MAS}){1,2}${DE_UNA_PARTE}?${PARA}?`)],
  ["monto", re(String.raw`${QUIEN}${DAR}\s+${VALOR}${DE_UNA_PARTE}?${PARA}`)],
  ["monto", re(String.raw`(?<v>${PARTE})${DE_UNA_PARTE}?${PARA}`)],
  ["monto", re(String.raw`${QUIEN}(?:me|nos)\s+(?:(?:tiene[n]?|debe[n]?)\s+(?:que\s+)?)?adelanta(?:r|n)?\s+${VALOR}${DE_UNA_PARTE}?${PARA}?`)],
];

// «Que aparte la fecha con 50 dólares».
ADELANTOS.push(["monto", re(String.raw`(?:que\s+)?(?:(?:me|se)\s+)?(?:aparten?|reserven?|separen?)\s+(?:la\s+)?(?:fecha|cita)\s+con\s+${VALOR}`)]);

const UNIDAD = String.raw`(?<u>d[ií]as?|days?|semanas?|weeks?|mes(?:es)?|months?)`;
const VIGE = String.raw`(?:(?:she|he|they)\s+wants{0,1}\s+(?:it\s+)?)?(?:(?:le\s+)?(?:doy|tiene|damos|deme|denme|pon|ponga|p[oó]ngale|put|make\s+it|give\s+it)\s+)?(?:(?:(?:la\s+)?(?:cotizaci[oó]n|proforma|oferta)|(?:the\s+)?(?:quote|offer)(?:\s+is)?)\s+)?(?:(?:es|esta|it['’]{0,1}s|it\s+is)\s+)?(?:vigencia|validez|v[aá]lid[ao]|vigente|vale|valga|valid|good)`;
const VIGENCIAS = [
  re(String.raw`(?:(?:la|the)\s+)?(?:cotizaci[oó]n|proforma|oferta|quote)\s+(?:dura|lasts)\s+(?<n>${N})\s+${UNIDAD}`),
  re(String.raw`${VIGE}(?:\s+(?:de|por|es|es\s+de|for))?\s*:?\s*(?<n>${N})\s+${UNIDAD}(?:\s+(?:de\s+)?(?:vigencia|validez))?`),
  re(String.raw`(?:(?:le\s+)?(?:doy|damos|deme|denme|pon|ponga|p[oó]ngale)\s+)?(?<n>${N})\s+${UNIDAD}\s+(?:de\s+)?(?:vigencia|validez)`),
];
const MESES = ["enero", "febrero", "marzo", "abril", "mayo", "junio", "julio", "agosto", "setiembre", "octubre", "noviembre", "diciembre"];
const MONTHS = ["january", "february", "march", "april", "may", "june", "july", "august", "september", "october", "november", "december"];
const UNIDADES_EN = ["first", "second", "third", "fourth", "fifth", "sixth", "seventh", "eighth", "ninth"];
const DIAS_EN = [...UNIDADES_EN, "tenth", "eleventh", "twelfth", "thirteenth", "fourteenth", "fifteenth", "sixteenth", "seventeenth", "eighteenth", "nineteenth", "twentieth", ...UNIDADES_EN.map((x) => `twenty ${x}`), "thirtieth", "thirty first"];
const DIA_PALABRA: Record<string, number> = { primero: 1, ...Object.fromEntries(DIAS_EN.map((x, i) => [x, i + 1])) };
const DIA = String.raw`(?:\d{1,2}(?:st|nd|rd|th|ro)?|primero|${[...DIAS_EN].sort((a, b) => b.length - a.length).join("|").replace(/ /g, "[\\s-]")}|(?:${PALABRA})(?!\p{L}))`;
const MES = String.raw`(?:${[...MESES, "septiembre", ...MONTHS].join("|")})`;
const HASTA = re(String.raw`${VIGE}\s+(?:hasta|until|till|through)\s+(?:(?:el|the)\s+)?(?:(?<d1>${DIA})\s+(?:de\s+|of\s+)?(?<m1>${MES})|(?<m2>${MES})\s+(?:the\s+)?(?<d2>${DIA}))`);
/** Days from today to that date, this year or the next; 0 = it cannot be kept (the document holds up to 90). */
function diasHasta(dia: string, mes: string, hoy: string): { dias: number; dia: number; mes: number } | null {
  const x = dia.toLowerCase().replace(/-/g, " "), d = DIA_PALABRA[x] ?? (/^\d/.test(x) ? parseInt(x, 10) : numero(x));
  const m = mes.toLowerCase() === "septiembre" ? 8 : Math.max(MESES.indexOf(mes.toLowerCase()), MONTHS.indexOf(mes.toLowerCase()));
  const base = Date.parse(`${hoy}T00:00:00Z`), anno = new Date(base).getUTCFullYear();
  if (!(d >= 1 && d <= 31) || m < 0 || !base) return null;
  const va = [anno, anno + 1].map((a) => Date.UTC(a, m, d)).find((t) => t > base && new Date(t).getUTCDate() === d);
  const dias = va ? Math.round((va - base) / 864e5) : 0;
  return dias >= 1 && dias <= 90 ? { dias, dia: d, mes: m } : null;
}

const GARANTIA = [
  re(String.raw`(?:(?:le\s+)?(?:doy|damos)\s+)?(?<n>${N})[\s-]+(?<u>mes(?:es)?|a[ñn]os?|d[ií]as?|months?|years?|days?)\s+(?:de\s+|of\s+)?(?:garant[ií]a|warranty)`),
  re(String.raw`(?:garant[ií]a|warranty)\s+(?:de\s+|por\s+|of\s+|for\s+)?(?<n>${N})\s+(?<u>mes(?:es)?|a[ñn]os?|d[ií]as?|months?|years?|days?)`),
];
const PAGO = re(String.raw`(?:(?:el\s+resto|el\s+saldo|(?:the\s+)?rest|(?:the\s+)?balance)(?:\s+(?:se\s+paga|is\s+due|due))?\s+(?:al|contra|cuando|en|on|upon|when|at)(?!\p{L})[^,;.\d]{2,40}|(?:se\s+)?paga(?:n)?\s+(?:al|contra|cuando)\s[^,;.\d]{2,40}|pago\s+contra\s+entrega|(?:payment|due|pay)\s+(?:on|upon)\s+(?:delivery|completion))(?<![\s])`);
const PLAZO = re(String.raw`(?:(?:lo\s+)?entrego|(?:se\s+)?entrega(?:mos)?|el\s+trabajo\s+(?:dura|tarda|toma)|(?:the\s+)?(?:job|work)\s+takes|delivery\s+in)\s+(?:(?:en|in)\s+)?(?<n>${N})\s+${UNIDAD}`);
const QUITA_ADELANTO = /^(?:(?:no|mejor|por favor|please|ya no) )*(?:quit\w*|elimin\w*|borr\w*|saqu\w*|remove|delete|drop) (?:(?:el|ese|the) )?(?:adelanto|anticipo|deposit)\b|^ya no (?:hay|va) (?:el )?(?:adelanto|anticipo)$/;
const SIN_ADELANTO = /(?<![\p{L}])(?:sin|no)\s+(?:(?:hay|pido|need)\s+)?(?:adelanto|anticipo|deposit)(?:\s+(?:needed|required))?(?![\p{L}])/iu;

const limpio = (t: string) => {
  let x = t.replace(/\s+/g, " ").replace(/\s+([,;.])/g, "$1").replace(/([,;.])(?:\s*[,;.])+/g, "$1");
  for (let antes = ""; antes !== x; ) { antes = x; x = x.replace(/^[\s,;.:]+|[\s,;:.]+$/g, "").replace(/(?:^|[\s,])(?:y|and|con|with|pero|but|que|tambi[eé]n|also|m[aá]s|plus)$/i, "").replace(/^(?:y|and|pero|but|tambi[eé]n|also|ah|ok|so)(?=[\s,])/i, ""); }
  return /^(?:(?:es|son|it s|its|it is|they|i|ellos|me|nos|que|la cotizacion|the quote|and|y|ok|va|queda|porfa|please|ponga|pongale|agregue|agreguele|incluya|add|put|include)\s*)*$/.test(plano(x).replace(/['’]/g, " ")) ? "" : x;
};

/** null = the message says no condition. `hoy`: YYYY-MM-DD, for «valid until January 15». */
export function condicionesDe(texto: string, hoy: string): Condiciones | null {
  if (/\?\s*$/.test(texto)) return null;
  if (QUITA_ADELANTO.test(plano(sinPunto(texto)))) return { resto: "", adelanto: null, notas: [] };
  let t = enCifras(texto), hubo = false;
  const salida: Condiciones = { resto: "", notas: [] };
  const corta = (m: RegExpExecArray) => { t = `${t.slice(0, m.index)}, ${t.slice(m.index + m[0].length)}`; hubo = true; };
  const fecha = HASTA.exec(t);
  if (fecha) {
    const g = fecha.groups!, v = diasHasta(g.d1 ?? g.d2, g.m1 ?? g.m2, hoy);
    if (v) { const en = /\bvalid\b|good|until|till/i.test(fecha[0]); salida.dias = v.dias; salida.notas.push(en ? `Valid until ${mayuscula(MONTHS[v.mes])} ${v.dia}.` : `Válida hasta el ${v.dia} de ${MESES[v.mes]}.`); corta(fecha); }
  }
  for (const r of VIGENCIAS) {
    const m = salida.dias ? null : r.exec(t); if (!m) continue;
    const u = m.groups!.u.toLowerCase(), dias = numero(m.groups!.n) * (/^(?:sem|week)/.test(u) ? 7 : /^(?:mes|month)/.test(u) ? 30 : 1);
    if (dias >= 1 && dias <= 90) { salida.dias = dias; corta(m); }
  }
  const sin = SIN_ADELANTO.exec(t); if (sin) { salida.adelanto = null; corta(sin); }
  for (const [tipo, r] of ADELANTOS) {
    const m = sin ? null : r.exec(t); if (!m) continue;
    const g = m.groups!, v = g.v.toLowerCase(), esParte = /%|ciento|percent|mitad|half|\//.test(v), dolares = /\$|d[oó]lar|dollar|bucks/.test(v);
    const n = esParte ? (/mitad|half|\//.test(v) ? 50 : parseInt(v, 10)) : montosEn(v.replace(/(?:us)?\$|d[oó]lares|dollars|bucks/g, " ").replace(/thousand/g, "mil"))[0]?.value ?? Number(v.replace(/[^\d]/g, ""));
    const en = /\b(?:deposit|down|up[\s-]?front|advance|paid|pays?|half|percent|they|need)\b/i.test(m[0]);
    const dicho = sinPunto(m[0].replace(/^\s*(?:(?:y|and|con|with|pero|but|tambi[eé]n|also|m[aá]s|plus)\s+)+/i, "").trim());
    if (!(n > 0)) continue;
    // Of one part only, or a share already received: their words, with no figure of ours.
    if (g.parte || tipo === "recibido" && esParte) salida.notas.push(`${mayuscula(dicho)}.`);
    else salida.adelanto = { tipo: tipo === "recibido" ? "recibido" : esParte ? "parte" : "monto", n, dolares, en, para: (g.para ?? "").trim(), dicho };
    corta(m);
    break;
  }
  // A warranty or a way of paying is cut only when the message says nothing else: with works, they are read as always.
  const antes = t, notas: string[] = []; let suyas = false;
  for (const r of [...GARANTIA, PAGO, PLAZO]) { const m = r.exec(t); if (m) { notas.push(`${mayuscula(sinPunto(m[0].replace(/^\s*(?:(?:y|and|con|with|pero|but)\s+)+/i, "").trim()))}.`); t = `${t.slice(0, m.index)}, ${t.slice(m.index + m[0].length)}`; suyas = true; } }
  if (suyas && !limpio(t)) { salida.notas.push(...notas); hubo = true; } else t = antes;
  if (!hubo) return null;
  salida.resto = limpio(t);
  return salida;
}

/** The note of the deposit, with the figure of the total as it is now; `total` null while a price is missing. */
export function notaDeAdelanto(a: Adelanto, total: number | null, dolares: boolean, dinero: (n: number) => string, en: boolean): string {
  const para = a.para ? ` ${a.para}` : "";
  if (a.tipo === "parte") return `${en ? "Deposit" : "Adelanto"}: ${a.n}${en ? "%" : " %"}${total ? ` (${dinero(dolares ? Math.round(total * a.n) / 100 : Math.round((total * a.n) / 100))})` : ""}${para}.`;
  // An amount in another currency, or one too small to be colones: as they said it.
  if (a.dolares && !dolares || !dolares && a.n < 500) return `${mayuscula(a.dicho)}.`;
  return `${a.tipo === "recibido" ? (en ? "Deposit received" : "Adelanto recibido") : en ? "Deposit" : "Adelanto"}: ${dinero(a.n)}${para}.`;
}
