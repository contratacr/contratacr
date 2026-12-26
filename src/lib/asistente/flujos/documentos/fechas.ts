import { plano } from "./_comun";

/**
 * DATES SAID FROM TODAY (24-Dec-2026): «since last November», «desde marzo», «salí hace 8 meses», «de junio a agosto del año pasado».
 * They are written with their month and year before anything reads the message, so the reading and its checks see the same date. Only what
 * has one reading: «de junio a agosto» without a year, or when somebody can start, stays as it was. Pure.
 */
const ES = ["enero", "febrero", "marzo", "abril", "mayo", "junio", "julio", "agosto", "septiembre", "octubre", "noviembre", "diciembre"];
const EN = ["january", "february", "march", "april", "may", "june", "july", "august", "september", "october", "november", "december"];
const M = String.raw`(${ES.join("|")}|setiembre|${EN.join("|")})(?![\p{L}])`, ANIO = String.raw`(?:19|20)\d{2}`;
const DIA = String.raw`(?:(?:el\s+)?(?:d[ií]a\s+)?\d{1,2}(?:ro)?\s+de\s+)?`, SIN_ANIO = String.raw`(?!\s+(?:(?:de|del)\s+)?(?:19|20)\d{2})(?!\s+\d{1,2}(?:st|nd|rd|th)?,?\s+(?:19|20)\d{2})`;
const ANTES = String.raw`(?<![\p{L}\d])`;
const N = String.raw`(\d{1,2}|un|una|a|one|dos|two|tres|three|cuatro|four|cinco|five|seis|six|siete|seven|ocho|eight|nueve|nine|diez|ten|once|eleven)`;
const NUM: Record<string, number> = { un: 1, una: 1, a: 1, one: 1, dos: 2, two: 2, tres: 3, three: 3, cuatro: 4, four: 4, cinco: 5, five: 5, seis: 6, six: 6, siete: 7, seven: 7, ocho: 8, eight: 8, nueve: 9, nine: 9, diez: 10, ten: 10, once: 11, eleven: 11 };
const mesDe = (w: string) => { const p = plano(w).replace("setiembre", "septiembre"), i = ES.indexOf(p); return (i >= 0 ? i : EN.indexOf(p)) + 1; };
/** «Disponible desde enero» is when they can start. */
const FUTURO = /\b(?:disponib\w*|available|availability|(?:puedo|podria|can|could|will) (?:empezar|entrar|comenzar|iniciar|start|begin)|proxim\w*|next)\b[^.;\n]*$/;
const re = (s: string) => new RegExp(s, "giu");

export function conFechas(texto: string, hoy: string): string {
  const y = Number(hoy.slice(0, 4)), m = Number(hoy.slice(5, 7)), en = (w: string) => EN.includes(plano(w)) && !ES.includes(plano(w));
  const atras = (n: number, ingles: boolean) => { const k = y * 12 + m - 1 - n; return `${(ingles ? EN : ES)[k % 12]} ${Math.floor(k / 12)}`; };
  const ultimo = (w: string, estricto: boolean) => { const k = mesDe(w); return `${w} ${k < m || !estricto && k === m ? y : y - 1}`; };
  let t = texto;
  const cambia = (patron: string, f: (g: string[]) => string) => { t = t.replace(re(patron), (...a) => { const i = a.findIndex((x, k) => k > 0 && typeof x === "number") , g = a.slice(0, i) as string[]; return FUTURO.test(plano((a[i + 1] as string).slice(0, a[i] as number))) ? g[0] : f(g); }); };
  cambia(String.raw`${ANTES}(?:el\s+)?a[ñn]o\s+antepasado(?!\p{L})|${ANTES}the\s+year\s+before\s+last(?!\p{L})`, () => String(y - 2));
  // «Marzo del año pasado», «last year in March».
  const RELATIVO = String.raw`((?:el\s+)?a[ñn]o\s+pasado|last\s+year|este\s+(?:mismo\s+)?a[ñn]o|this\s+year)(?!\p{L})`, deEse = (x: string) => (/pasado|last/i.test(x) ? y - 1 : y);
  cambia(String.raw`${ANTES}${M},?\s+(?:del?\s+|of\s+)?${RELATIVO}`, (g) => `${g[1]} ${deEse(g[2])}`);
  cambia(String.raw`${ANTES}${RELATIVO},?\s+(?:(?:en|in)\s+)?${M}`, (g) => `${g[2]} ${deEse(g[1])}`);
  // The day says nothing in a résumé.
  cambia(String.raw`${ANTES}(?:el\s+)?\d{1,2}(?:ro)?\s+de\s+(?=${M}\s+(?:del?\s+)?${ANIO})`, () => "");
  cambia(String.raw`${ANTES}${M}\s+\d{1,2}(?:st|nd|rd|th)?,?\s+(${ANIO})`, (g) => `${g[1]} ${g[2]}`);
  // «De junio a agosto de 2023», «november to march 2023».
  cambia(String.raw`${ANTES}${M}\s*(-|–|al?|hasta|to|until|till|through|(?<=\b(?:entre|between)\s+\p{L}+\s+)(?:y|and))\s*${M}\s+(?:del?\s+)?(${ANIO})`, (g) => `${g[1]} ${mesDe(g[1]) > mesDe(g[3]) ? Number(g[4]) - 1 : g[4]} ${en(g[1]) ? "to" : "a"} ${g[3]} ${g[4]}`);
  cambia(String.raw`${ANTES}(?:(?:this\s+)?past|last)\s+${M}${SIN_ANIO}`, (g) => ultimo(g[1], true));
  cambia(String.raw`${ANTES}(?:el\s+)?(?:${M}\s+pasado|(?:pasado|[uú]ltimo)\s+${M})(?!\p{L})${SIN_ANIO}`, (g) => ultimo(g[1] ?? g[2], true));
  cambia(String.raw`${ANTES}(desde|since)\s+(?:este\s+|this\s+)?${DIA}${M}(?:\s+\d{1,2}(?:st|nd|rd|th)?(?!\d))?${SIN_ANIO}(?!\s+(?:pr[oó]xim[oa]|que\s+viene|entrante))(?!\s*(?:-|–|(?:al?|hasta|to|until|till|through)\s+(?:${ES.join("|")}|setiembre|${EN.join("|")})))`, (g) => `${g[1]} ${ultimo(g[2], false)}`);
  cambia(String.raw`${ANTES}(?:el\s+)?mes\s+pasado(?!\p{L})`, () => atras(1, false));
  cambia(String.raw`${ANTES}last\s+month(?!\p{L})`, () => atras(1, true));
  cambia(String.raw`${ANTES}(desde|entr[eé]|empec[eé]|comenc[eé]|inici[eé]|sal[ií]|renunci[eé]|me\s+fui|me\s+(?:echaron|despidieron|sacaron))(\s+(?:ah[ií]|de\s+ah[ií]|a\s+trabajar(?:\s+ah[ií])?))?\s+hace\s+(?:como\s+|unos\s+)?${N}\s+mes(?:es)?(?!\p{L})`, (g) => `${g[1]}${g[2] ?? ""}${/^desde$/i.test(g[1]) ? "" : " en"} ${atras(NUM[plano(g[3])] ?? Number(g[3]), false)}`);
  // «Salí hace un año y medio», «hace 2 años y 3 meses»: counted in months; the half says only the year.
  cambia(String.raw`${ANTES}(desde|entr[eé]|empec[eé]|comenc[eé]|inici[eé]|sal[ií]|renunci[eé]|me\s+fui|me\s+(?:echaron|despidieron|sacaron))(\s+de\s+ah[ií])?\s+hace\s+(?:como\s+|unos\s+)?${N}\s+a[ñn]os?\s+y\s+(?:(medio)|${N}\s+mes(?:es)?)(?!\p{L})`, (g) => `${g[1]}${g[2] ?? ""}${/^desde$/i.test(g[1]) ? "" : " en"} ${g[4] ? atras(12 * (NUM[plano(g[3])] ?? Number(g[3])) + 6, false).slice(-4) : atras(12 * (NUM[plano(g[3])] ?? Number(g[3])) + (NUM[plano(g[5])] ?? Number(g[5])), false)}`);
  // «Salí hace 2 años»: the year of leaving.
  cambia(String.raw`${ANTES}(sal[ií]|renunci[eé]|me\s+fui|me\s+(?:echaron|despidieron|sacaron))(\s+de\s+ah[ií])?\s+hace\s+(?:como\s+|unos\s+)?${N}\s+a[ñn]os?(?!\p{L})(?!\s+y\s)`, (g) => `${g[1]}${g[2] ?? ""} en ${y - (NUM[plano(g[3])] ?? Number(g[3]))}`);
  cambia(String.raw`${ANTES}(left|quit|resigned|stopped)(\s+there)?\s+(?:about\s+|around\s+)?${N}\s+years?\s+ago(?!\p{L})`, (g) => `${g[1]}${g[2] ?? ""} in ${y - (NUM[plano(g[3])] ?? Number(g[3]))}`);
  cambia(String.raw`${ANTES}(?:about\s+|around\s+)?${N}\s+months?\s+ago(?!\p{L})`, (g) => `in ${atras(NUM[plano(g[1])] ?? Number(g[1]), true)}`);
  return t.replace(/\b(since|from|until) in (?=[a-z]+ (?:19|20)\d{2})/gi, "$1 ");
}

const FECHA = String.raw`(?:anos?|fechas?|cuando|meses|cuanto (?:tiempo|dure|estuve)|years?|dates?|when|months?|how long)`;
const OLVIDO = String.raw`(?:(?:no|tampoco) (?:me )?(?:lo |la |los |las )?(?:recuerdo|acuerdo|se|sabria|tengo clar\w*)|(?:se )?me (?:olvid\w*)|olvide|ni idea|ni se|(?:dont|do not|cant|cannot|couldnt|not) (?:really )?(?:remember|recall|know|sure)|forgot|forget|no idea)`;
const SIN_FECHA = new RegExp(String.raw`\b${OLVIDO}\b(?: \w+){0,5}? ${FECHA}\b|\b${FECHA}\b(?: \w+){0,3}? ${OLVIDO}\b`, "g");
/** «No me acuerdo en qué año entré», «the dates, I can't remember»: where each one ends in the text (plain letters). */
export const olvidos = (texto: string): { t: string; fines: number[] } => { const t = plano(texto).replace(/['’]/g, "").replace(/[,:]+/g, " ").replace(/ +/g, " "); return { t, fines: [...t.matchAll(SIN_FECHA)].map((m) => m.index + m[0].length) }; };
/** The dates of what is being told are not remembered, and no other date is said. */
export const noRecuerdaFecha = (texto: string): boolean => olvidos(texto).fines.length > 0;

/** «Hasta 2022» and «desde 2019» of the same job are one period. */
export function juntarFechas(antes: string, ahora: string): string {
  const fin = (f: string) => /^(?:hasta|until) ((?:\d\d\/)?\d{4})$/.exec(f)?.[1], ini = (f: string) => /^((?:\d\d\/)?\d{4})(?: – Present)?$/.exec(f)?.[1], a = (f: string) => Number(f.slice(-4));
  const [i, f] = fin(ahora) ? [ini(antes), fin(ahora)] : [ini(ahora), fin(antes)];
  return i && f && a(i) <= a(f) ? `${i} – ${f}` : ahora;
}

const suelta = (t: string): { mes: number; anio: string } | null => {
  const m = re(String.raw`^\s*(?:(?:de|del|en|in)\s+)?(?:${M})?\s*(?:(?:de|del|of)\s+)?(${ANIO})?\s*$`).exec(t);
  return m && (m[1] || m[2]) ? { mes: m[1] ? mesDe(m[1]) : 0, anio: m[2] ?? "" } : null;
};
/** «No era octubre, fue noviembre del 2021» over «10/2021 – 03/2024». null = that date is not there, or is there twice. */
export function otraFecha(fechas: string, era: string, es: string): string | null {
  const a = suelta(era), b = suelta(es); if (!a || !b) return null;
  const partes = fechas.split(" – "), van = partes.flatMap((p, i) => { const m = /^(?:(\d\d)\/)?(\d{4})$/.exec(p); return m && (!a.mes || Number(m[1] ?? 0) === a.mes) && (!a.anio || m[2] === a.anio) ? [{ i, mes: m[1] ?? "", anio: m[2] }] : []; });
  if (van.length !== 1) return null;
  const [{ i, mes, anio }] = van, nuevoMes = b.mes ? String(b.mes).padStart(2, "0") : mes;
  return partes.map((p, k) => (k === i ? `${nuevoMes ? `${nuevoMes}/` : ""}${b.anio || anio}` : p)).join(" – ");
}
