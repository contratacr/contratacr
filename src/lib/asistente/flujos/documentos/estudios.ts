import type { Fila, Texto2 } from "@/lib/asistente/flujos/tipos";
import { CORREO, dicho, mayuscula, plano, sinPunto, una } from "./_comun";
import { bienEscrito, institucion, nombreDeLugar } from "./instituciones";
import { noRecuerdaFecha } from "./fechas";
import { estudioDicho, periodoEn, sinHasta } from "./historia";
import type { CvEntry } from "@/lib/cv/model";

/**
 * A STUDY HAS THREE PARTS (23-Dec-2026): what, where and when. Each one is read from what the person wrote and the one that is missing is
 * asked. A row is {estudio, lugar, fechas, leido:"1"}; «-» is a part the person has no answer for, and it is left out. An acronym of
 * several institutions waits in `cuales`. Pure.
 */
const NADA = "-";
const hay = (v?: string) => !!v && v !== NADA;

const DOS = String.raw`(?:'|’)?(\d{2})`;
const SIGUE = /\b(?:(?:todavia|aun|sigo|actualmente|ahora|ahorita)\b.{0,24}?\b(?:estudi\w*|ahi|en eso|cursand\w*|sacand\w*|trabaj\w*|activ\w*)|(?:lo |la |los )?(?:estoy|sigo) (?:estudiando|cursando|sacando|terminando|en eso|ahi|activ[oa]|trabajando)|(?:todavia|aun|actualmente|a la actualidad|hasta (?:la fecha|hoy|ahora|ahorita)|presente|en curso|no (?:he terminado|la he terminado|lo he terminado)|sigo ahi|es el actual|es mi trabajo actual)|(?:i am |im |i m )?(?:still|currently)(?: (?:studying|enrolled|there|working|in it|in progress|doing it|working there))?|in progress|ongoing|i (?:still )?(?:study|work) there(?: now)?|to date|until now|present)\b/;
/** Years as people say them: «15 al 19», «hace 3 años», «el año pasado», «desde 2022, todavía estudio». `hoy` is this year. */
export function periodoDicho(texto: string, hoy: number, solo = false): { fechas: string; resto: string } {
  const siglo = (n: string) => String(Number(n) <= (hoy % 100) + 6 ? 2000 + Number(n) : 1900 + Number(n));
  let t = texto.replace(/\b(?:el\s+)?a[ñn]o\s+pasado\b|\blast\s+year\b/gi, String(hoy - 1)).replace(/\b(?:este\s+(?:mismo\s+)?a[ñn]o|this\s+year)\b/gi, String(hoy));
  // «Del 2015 al 19».
  t = t.replace(new RegExp(String.raw`\b((?:19|20)\d{2})(\s*(?:-|–|a|al|hasta|to|y)\s*(?:el\s+)?)${DOS}(?![\d/]|\s*(?:a[ñn]os|years|de\s+edad))`, "gi"), (_x, a: string, m: string, b: string) => `${a}${m}${siglo(b)}`);
  if (solo || /\b(?:de|del|desde|from)\s+(?:el\s+)?(?:'|’)?\d{2}\s*(?:al|a|hasta|to)\s*(?:el\s+)?(?:'|’)?\d{2}\b/i.test(t)) t = t.replace(new RegExp(String.raw`(?<![\d/:.,])${DOS}(\s*(?:-|–|al?|hasta|to|y)\s*(?:el\s+)?)${DOS}(?![\d/:.,]|\s*(?:mil|a[ñn]os|years))`, "i"), (_x, a: string, m: string, b: string) => `${siglo(a)}${m}${siglo(b)}`);
  t = t.replace(/\b(en\s+el\s+|in\s+)(?:'|’)?([4-9]\d)(?=\s*(?:$|[,.;)]))/i, (_x, a: string, n: string) => `${a}19${n}`);
  if (solo) t = t.replace(/^(\s*(?:en|in|el|del?|desde|since|la|hasta)?\s*(?:el\s+)?)(?:'|’)?(\d{2})(\s*[.!]?\s*)$/i, (_x, a: string, n: string, z: string) => `${a}${siglo(n)}${z}`);
  const m = SIGUE.exec(plano(t)), p = periodoEn(t);
  if (m && !/\d\D+(?:19|20)\d{2}$/.test(p.fechas)) {
    const anio = /^(?:(?:0[1-9]|1[0-2])\/)?(?:19|20)\d{2}/.exec(p.fechas)?.[0], resto = quitarSigue(p.fechas ? p.resto : t);
    return { fechas: anio ? `${anio} – Present` : "Present", resto };
  }
  // «Hace 3 años»: the year, not how long it lasted.
  const hace = /\bhace\s+(?:como\s+|unos\s+)?(\d{1,2}|un|dos|tres|cuatro|cinco|seis|siete|ocho|nueve|diez)\s+a[ñn]os?\b(?!\s+que)|\b(\d{1,2}|a|one|two|three|four|five|six|seven|eight|nine|ten)\s+years?\s+ago\b/i.exec(t);
  if (hace && !/(?:19|20)\d{2}/.test(t)) {
    const n = (hace[1] ?? hace[2])!.toLowerCase(), k = Number(n) || (({ un: 1, a: 1, one: 1, dos: 2, two: 2, tres: 3, three: 3, cuatro: 4, four: 4, cinco: 5, five: 5, seis: 6, six: 6, siete: 7, seven: 7, ocho: 8, eight: 8, nueve: 9, nine: 9, diez: 10, ten: 10 }) as Record<string, number>)[n]!;
    return { fechas: String(hoy - k), resto: t.replace(hace[0], " ") };
  }
  return p;
}
const quitarSigue = (t: string) => { const n = [...t.normalize("NFC")].map((c) => c.normalize("NFD")[0]!.toLowerCase()).join(""), m = SIGUE.exec(n); return m ? `${t.normalize("NFC").slice(0, m.index)} ${t.normalize("NFC").slice(m.index + m[0].length)}` : t; };

/** Schooling that is complete as it is said: nobody writes the year of the sixth grade. */
const SOLO_ASI = /\b(?:sin terminar|sin concluir|incomplet\w*|inconclus\w*|no (?:lo |la )?termin\w*|unfinished|not finished|did(?:n ?t| not) finish|primaria|escuela primaria|elementary|primary school|(?:primer|segundo|tercer|cuarto|quinto|sexto|septimo|setimo|octavo|noveno|decimo|undecimo|duodecimo|\d{1,2}(?:o|th|er|do|to|mo|vo|no)?) (?:ano|grado|grade)|(?:sixth|seventh|eighth|ninth|tenth|eleventh|twelfth) grade)\b/;
const LUGAR = /^(?:(?:el|la|un|una|the|a) )?(?:liceo|colegio|escuela|universidad|instituto|academia|ctp|cindea|ipec|centro|conservatorio|unidad pedagogica|seminario|complejo educativo|saint|st|university|college|institute|academy)\b(?! (?:sin|completo|completa|incomplet|primaria|secundaria|nocturn[oa]$|terminad))(?= \S)/;
const VERBO = /^\s*(?:(?:y|e|and|tambi[eé]n|also|despu[eé]s|luego|then|pues|bueno|no|perd[oó]n|es|fue|era|en realidad|actually|sorry|it was|it is|it's)[\s,]+)*(?:(?:yo\s+)?(?:estudi[eéo]|estoy\s+(?:estudiando|sacando|cursando)|saqu[eé]|tengo|hice|termin[eé]|complet[eé]|llev[eé]|curs[eé]|me\s+gradu[eé](?:\s+(?:de|en|como))?|soy|i(?:'m|\s+am)\s+studying|i(?:\s+have)?\s+(?:studied|have|finished|completed|got|did|graduated(?:\s+(?:in|as|from))?)|studied|graduated(?:\s+(?:in|as|from))?)(?!\p{L}))?\s*(?:(?:el|la|un|una|a|an|my|mi)\s+(?=\p{L}))?/iu;
const SOBRA = /^(?:[\s,.;:–\-()]|(?:en|el|la|los|las|de|del|at|in|the|from|of|y|and|con|por|un|una|es|fue|era|no|ah[ií]|ya|desde|hasta|a|al|to|since|mi|my|carrera|la carrera|perd[oó]n|sorry|it|was|is|there|pero|but)(?![\p{L}]))+|(?:[\s,.;:–\-()]|(?<![\p{L}])(?:en|el|la|los|las|de|del|at|in|the|from|of|y|and|con|por|ah[ií]|ya|desde|hasta|a|al|to|since|para|there|pero|but))+$/giu;
export type Partes = { titulo: string; lugar: string; fechas: string; cuales?: string[] };
/** One study, in its parts. Nothing is added; what is missing stays empty. */
export function partirEstudio(texto: string, hoy: number, o: { respuesta?: boolean; en?: boolean } = {}): Partes {
  const limpio = una(texto.replace(CORREO, " "), 400), p = periodoDicho(limpio, hoy, false), sin = p.fechas ? p.resto : limpio;
  const h = institucion(sin, o.respuesta);
  let resto = (h ? h.resto : sin).replace(/\(\s*\)/g, " "), lugar = h?.nombre ?? "", cuales = h?.opciones;
  const sede = lugar ? /(?:,\s*)?\b((?:sede|campus)\s+(?:(?:de|del|la)\s+)*\p{L}+(?:\s+\p{Lu}\p{L}+)?)/iu.exec(resto) : null;
  if (sede) { lugar += `, ${sede[1].toLowerCase().replace(/\p{L}+$/u, (w) => mayuscula(w))}`; resto = resto.replace(sede[0], " "); }
  resto = resto.replace(VERBO, "");
  if (!lugar && !cuales) {
    // «Bachillerato en el Liceo de Atenas», «contabilidad, colegio Santa Cecilia», «derecho en la UC».
    const trozos = [...resto.matchAll(/(?:^|[,|–—(]|\s(?:en|del?|at|from|in)(?=\s))\s*/giu)].map((m) => resto.slice(m.index + m[0].length).split(/[,|–—)]/)[0].trim()).filter(Boolean);
    const suyo = trozos.find((x) => LUGAR.test(plano(x))) ?? trozos.findLast((x) => /[a-z]\S* (?:university|college|high school|institute|academy)$/i.test(plano(x)) && !/ (?:at|in|from) |^(?:my|a|the) \S+$/.test(plano(x)));
    if (suyo) { lugar = nombreDeLugar(suyo.replace(/^(?:el|la|un|una|the|a)\s+/i, "")); resto = resto.replace(suyo, " , "); }
    else for (const x of trozos.slice(1)) { const v = institucion(x, true); if (v?.opciones) { cuales = v.opciones; resto = resto.replace(x, " , "); break; } }
  }
  const titulo = bienEscrito(resto.replace(/\s*,(?:\s*,)+\s*/g, ", ").replace(SOBRA, "").replace(/\s+([,.;])/g, "$1").replace(/\s*,\s*$/, ""), o.en);
  return { titulo: /\p{L}{2}/u.test(titulo) ? titulo.slice(0, 160) : "", lugar: lugar.slice(0, 160), fechas: sinHasta(p.fechas), ...(cuales ? { cuales } : {}) };
}
const aFila = (p: Partes): Fila => ({ ...(p.titulo ? { estudio: p.titulo } : {}), ...(p.lugar ? { lugar: p.lugar } : {}), ...(p.fechas ? { fechas: p.fechas } : {}), ...(!p.lugar && p.cuales ? { cuales: p.cuales.join("|") } : {}), leido: "1" });

/** Every study of a message: «bachillerato en el liceo 2010, administración en la ulacit 2015 a 2019 y un curso de Excel en el INA». */
export function estudiosDichos(texto: string, hoy: number, en = false): Fila[] {
  texto = texto.replace(/^\s*(?:(?:yo|i|solo|s[oó]lo|only|just)\s+)*(?:llegu[eé]\s+(?:a|hasta)|(?:estudi[eé]|hice|fui)\s+hasta|(?:went|got|studied|made\s+it)\s+(?:up\s+)?to)\s+(?:(?:el|la|the)\s+)?/iu, "").replace(/(?:\s*,)?\s+(?:nada\s+m[aá]s|no\s+m[aá]s|nom[aá]s|solamente|[uú]nicamente|only|that['’]?s\s+(?:it|all))\s*[.!]*$/iu, "");
  const lineas = texto.split(/\n+|;\s*|\.\s+(?=\p{L})/u).map((x) => x.trim()).filter((x) => /[\p{L}\d]{2}/u.test(x)), filas: Fila[] = [];
  for (const linea of lineas) {
    // A comma separates parts or studies; «y» separates studies only after a place or a year.
    const trozos = linea.split(/,\s*(?:y\s+|and\s+)?(?=\S)/i).flatMap((x) => {
      const l: string[] = []; let falta = x;
      for (const m of x.matchAll(/\s+(?:y\s+(?:luego|despu[eé]s|tambi[eé]n)|y|and|then|luego|despu[eé]s)\s+/giu)) {
        const antes = falta.slice(0, m.index - (x.length - falta.length)), p = partirEstudio(antes, hoy, { en });
        if ((p.lugar || p.cuales || p.fechas) && /\p{L}{3}/u.test(x.slice(m.index + m[0].length)) && !SIGUE.test(plano(x.slice(m.index + m[0].length)).split(" ").slice(0, 4).join(" "))) { l.push(antes); falta = x.slice(m.index + m[0].length); }
      }
      return [...l, falta];
    });
    let fila: Fila | null = null;
    trozos.forEach((x, i) => {
      // «One year of community college, didn't finish»: said, and it is not another study.
      if (i && fila && /^(?:(?:i\s+)?(?:didn['’]?t|did\s+not|never)\s+finish(?:ed)?(?:\s+it)?|no\s+(?:l[oa]\s+)?termin[eé])$/iu.test(sinPunto(x))) return;
      // «Studying nursing at UNA, third year»: how far they are in that one.
      if (i && fila?.estudio && /^(?:(?:voy|estoy)\s+(?:por|en)\s+)?(?:el\s+|my\s+|in\s+)*(?:(?:primer|segundo|tercer|cuarto|quinto)\s+año|(?:first|second|third|fourth|fifth|final|last)\s+year|(?:voy\s+)?por\s+la\s+mitad|halfway(?:\s+through)?)$/iu.test(sinPunto(x))) { if (!fila.fechas) fila.fechas = en ? "Present" : "Actualidad"; return; }
      const p = partirEstudio(x, hoy, { en, respuesta: trozos.length > 1 || lineas.length === 1 });
      // «Título, Bellas Artes, 2015»: a name after the title is the place.
      if (i && p.titulo && !p.lugar && !p.cuales && fila?.estudio && !fila.lugar && !fila.cuales && /^\s*(?:en\s+(?:el|la)\s+|at\s+)?\p{Lu}/u.test(x) && !/^(?:tecnico|bachiller|curso|licencia|maestria|diplomado|certifica|course|degree|diploma)/.test(plano(p.titulo))) { p.lugar = nombreDeLugar(p.titulo); p.titulo = ""; }
      const n = aFila(p), choca = !!fila && (!!n.estudio && !!fila.estudio && !!(fila.lugar || fila.cuales || fila.fechas) || !!(n.lugar || n.cuales) && !!(fila.lugar || fila.cuales) || !!n.fechas && !!fila.fechas);
      if (!n.estudio && !n.lugar && !n.fechas && !n.cuales) return;
      if (!fila || choca) { fila = n; filas.push(n); return; }
      const junto = n.estudio && fila.estudio ? { ...n, estudio: `${fila.estudio}, ${n.estudio.charAt(0).toLowerCase()}${n.estudio.slice(1)}` } : n;
      Object.assign(fila, junto);
    });
  }
  // A year alone in its line belongs to the one before.
  return filas.reduce<Fila[]>((l, f) => { const a = l.at(-1); if (a && !f.estudio && !(f.lugar && a.lugar) && !(f.fechas && a.fechas)) Object.assign(a, f); else l.push(f); return l; }, []).filter((f) => f.estudio || f.lugar || f.cuales).slice(0, 12);
}
/** What the model wrote, «Título, lugar, año» or its parts. */
export function filaLeida(x: unknown, hoy: number, en: boolean): Fila | null {
  if (x && typeof x === "object") { const o = x as Record<string, unknown>, s = (k: string) => (typeof o[k] === "string" ? (o[k] as string) : ""); return estudiosDichos([s("titulo") || s("estudio"), s("lugar"), s("fechas")].filter(Boolean).join(", "), hoy, en)[0] ?? null; }
  if (typeof x !== "string" || !x.trim()) return null;
  const l = estudiosDichos(x, hoy, en), f = l[0]; if (!f) return null;
  return l.length > 1 ? aFila(partirEstudio(x, hoy, { en })) : f;
}

const viejo = (f: Fila) => !f.leido && !f.lugar && !f.fechas && !f.cuales;
/** The studies as the document has them; a row written before in one line is read here. */
export const comoEntrada = (f: Fila): CvEntry[] => {
  if (viejo(f)) return (f.estudio ?? "").split(/\n+|;\s*/).filter((x) => /\p{L}{2}/u.test(x)).map(estudioDicho);
  const t = hay(f.estudio) ? f.estudio! : "", l = hay(f.lugar) ? f.lugar! : "", p = hay(f.fechas) ? f.fechas! : "";
  return t || l ? [{ title: t || l, organization: t ? l : "", period: p, description: "" }] : [];
};
/** With no school told («high school», «no»), its years say nothing. */
const SECUNDARIA = /^(?:(?:el|la|a|my) )?(?:colegio|bachiller(?:ato)?|secundaria|high school)(?: (?:diploma|completo|completa|graduate))?$/;
/** Which part is worth asking. */
export const pideLugar = (f: Fila) => (!viejo(f) || !estudioDicho(f.estudio ?? "").organization) && !SOLO_ASI.test(plano(f.estudio ?? "")) && (hay(f.estudio) || !!f.cuales || !!f.fechas);
export const pideFechas = (f: Fila) => !(hay(f.estudio) && f.lugar === NADA && SECUNDARIA.test(plano(f.estudio!))) && (!viejo(f) || !estudioDicho(f.estudio ?? "").period) && !SOLO_ASI.test(plano(f.estudio ?? "")) && (hay(f.estudio) || hay(f.lugar));
const parteQueFalta = (f: Fila) => (!f.estudio ? "estudio" : !f.lugar && pideLugar(f) ? "lugar" : !f.fechas && pideFechas(f) ? "fechas" : null);
export const incompleta = (f: Fila) => !!parteQueFalta(f);
const COLEGIO = /^(?:liceo|colegio|cindea|escuela|ctp)\b|high school$/;
export const preguntaDeTitulo = (f: Fila): Texto2 => (f.lugar ? COLEGIO.test(plano(f.lugar)) ? dicho("¿Qué sacó ahí? Por ejemplo: bachillerato, o hasta noveno año.", "What did you complete there? For example: high school diploma, or up to ninth grade.") : dicho("¿Qué estudió ahí?", "What did you study there?") : dicho("¿Qué estudió, dónde y en qué año? Por ejemplo: Bachillerato en el Liceo de Atenas, 2015.", "What did you study, where and in what year? For example: High school diploma at Liceo de Atenas, 2015."));
export const preguntaDeLugar = (f: Fila): Texto2 => {
  const l = (f.cuales ?? "").split("|").filter(Boolean); if (!l.length) return f.cuales !== undefined ? dicho("¿Cómo se llama completo ese centro de estudios?", "What is the full name of that school?") : dicho("¿En qué institución lo estudió?", "Which institution was it at?");
  const junta = (y: string) => `${l.slice(0, -1).join(", ")} ${y} ${l.at(-1)}`; return dicho(`¿Cuál de estas es: ${junta("o")}?`, `Which one is it: ${junta("or")}?`);
};
export const chipsDeLugar = (f: Fila): Texto2[] => (f.cuales ?? "").split("|").filter(Boolean).map((x) => dicho(x, x));
export const preguntaDeFechas = dicho("¿En qué años estudió ahí? Por ejemplo: 2015 a 2019. Si todavía estudia, dígamelo.", "What years did you study there? For example: 2015 to 2019. If you are still studying, tell me.");

/** The answer to the part being asked, with whatever else it says. null = the rules cannot tell. `seguro`: nothing is left over. */
export function contestaEstudio(texto: string, f: Fila, hoy: number, en = false, seguro = false): Fila | null {
  const pide = parteQueFalta(f); if (!pide || /\?\s*$/.test(texto) || !texto.trim()) return null;
  const t = plano(texto).replace(/[^a-z0-9 ]+/g, " ").trim();
  if (pide === "lugar" && f.cuales) {
    const dichas = t.split(" ").filter((w) => w.length > 3 && !/^(?:universidad|costa|rica|university)$/.test(w)), op = f.cuales.split("|").filter((x) => dichas.some((w) => plano(x).split(/[^a-z]+/).includes(w)));
    if (op.length === 1) { const { cuales: _, ...g } = f; void _; return { ...g, lugar: institucion(op[0], true)?.nombre ?? op[0] }; }
  }
  const solo = pide === "fechas" ? periodoDicho(texto, hoy, true) : null, p = partirEstudio(solo?.fechas ? solo.resto : texto, hoy, { respuesta: pide !== "fechas", en }); if (solo?.fechas) p.fechas = sinHasta(solo.fechas);
  if (pide === "fechas" && !p.fechas && noRecuerdaFecha(texto)) return { ...f, fechas: NADA };
  if (pide === "fechas" && p.fechas && !p.titulo && !p.lugar) return { ...f, fechas: p.fechas };
  const { cuales: _c, ...g } = { ...f }; void _c;
  if (p.lugar && !hay(f.lugar)) g.lugar = p.lugar; else if (p.cuales?.length && !hay(f.lugar)) return { ...f, cuales: p.cuales.join("|"), ...(p.fechas && !f.fechas ? { fechas: p.fechas } : {}) };
  // «No, fue en la Latina».
  else if (p.lugar && p.lugar !== f.lugar) { if (!/^\W*(?:no|perd[oó]n|mejor|en realidad|sorry|actually)\b/i.test(texto)) return null; g.lugar = p.lugar; }
  if (p.fechas && !f.fechas) g.fechas = p.fechas;
  if (p.titulo) {
    if (seguro) return null;
    if (!f.estudio) g.estudio = p.titulo; else if (pide === "lugar" && !g.lugar) g.lugar = nombreDeLugar(p.titulo); else return null;
  }
  return JSON.stringify(g) !== JSON.stringify(f) && (hay(g[pide]) || Object.keys(g).length > Object.keys(f).length) ? g : null;
}
const raices = (x: string) => (plano(x).match(/[a-z]{4,}/g) ?? []).map((w) => w.slice(0, 5)).filter((w) => !["unive", "costa", "coleg", "liceo", "insti", "curso", "tecni", "bachi"].includes(w));
const parecen = (a = "", b = "") => { if (!hay(a) || !hay(b)) return false; if (plano(a) === plano(b)) return true; const x = raices(a), y = new Set(raices(b)); return x.some((w) => y.has(w)); };
/** The same study told again. */
const misma = (a: Fila, b: Fila) => (hay(a.estudio) && hay(b.estudio) ? parecen(a.estudio, b.estudio) || plano(a.estudio!) === plano(b.estudio!) : parecen(a.lugar, b.lugar));
/**
 * The new reading over what was noted. A part already known stays unless this message says the other one; a part closed with «-» stays
 * closed. `dice` tells if a value is in the last message.
 */
export function mezclarEstudios(antes: Fila[], ahora: Fila[], dice: (v: string, parte: string) => boolean, quita: boolean): Fila[] {
  const libres = [...ahora], igual = antes.length === ahora.length;
  const filas = antes.flatMap((a, i): Fila[] => {
    if (viejo(a)) { const [e] = comoEntrada(a); a = { ...(e?.title ? { estudio: e.title } : {}), ...(e?.organization ? { lugar: e.organization } : {}), ...(e?.period ? { fechas: e.period } : {}), leido: "1" }; }
    let k = libres.findIndex((n) => misma(a, n)); if (k < 0 && igual && libres.length === antes.length - i) k = 0;
    if (k < 0) return quita ? [] : [a];
    const [n] = libres.splice(k, 1), g: Fila = { ...a };
    for (const p of ["estudio", "lugar", "fechas"]) if (n[p] && n[p] !== a[p] && (!hay(a[p]) || dice(n[p], p)) && !(p === "estudio" && hay(a[p]) && plano(n[p]) === plano(a[p]!))) g[p] = n[p];
    if (g.lugar && g.cuales) delete g.cuales; else if (!g.lugar && n.cuales) g.cuales = n.cuales;
    return [g];
  });
  return [...filas, ...libres].slice(0, 12);
}
