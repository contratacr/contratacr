import type { Datos, Fila, Reglas } from "@/lib/asistente/flujos/tipos";
import type { ToolContext } from "@/lib/asistente/types";
import { CORREO, dicho, lista, mayuscula, nombrePropio, plano, sinGritar, sinPunto, txt, una } from "./_comun";
import { loQueEstaMal, seVuelveAPedir, sinCorregir, valorCorrecto } from "./correccion";
import { estudiosDichos } from "./estudios";
import { listaDicha, periodoEn, trabajosDichos, type Trabajo } from "./historia";
import { lugarDe } from "@/lib/asistente/tools/buscar/entender";
import { clasificarNombre, nombreYResto, pareceCargo, sinPresentar } from "./nombres";

/**
 * THE RÉSUMÉ WHEN THE MODEL DOES NOT ANSWER (24-Dec-2026): each fact of a message in its own place, only the ones the rules are sure of.
 * What they are not sure of is asked or said back; it is never kept somewhere else. Pure.
 */
const IDIOMA = /^(?:(?:hablo|i speak) )?(?:espanol|ingles|frances|portugues|italiano|aleman|mandarin|lesco|english|spanish|french|portuguese|german|italian)\b/;
const NIVEL_SOLO = /^(?:(?:soy|i am|im|muy|very) )*(?:nativ[oa]|native|basic[oa]?|intermedi[oa]|intermediate|avanzad[oa]|advanced|fluid[oa]|fluent|bilingue|bilingual|[abc][12])$/;
const ESTUDIO = /\b(?:bachiller\w*|noveno|octavo|septimo|sexto|decimo|undecimo|primaria|secundaria|diplomado|licenciatura|maestria|universidad|high school|college|bachelor\w*|degree|diploma|certified|certificad[oa]|certification|certificate|curso|course|graduad[oa]|graduated|tecnico (?:medio|en)|estudi(?:e|o|ante)|studied|ina)\b/;
const HISTORIA = /^(?:(?:pues|bueno|yo|y|and|tambien|also)\s+)*(?:he trabajado|trabaj[eoé]|labor[eé]|estuve (?:en|trabajando)|i(?: have|'ve)? worked|worked)(?!\p{L})/iu;
const SABE = /^(?:(?:y|and|tambien|also) )*(?:manejo|se [a-z]+(?:ar|er|ir)|domino|i know|i can|licencia|driver)\b/;
/** What was done there, never another job: «contestar llamadas y archivar», «answered phones». */
const HACIA = /^(?:(?:yo|i|me encargaba de|hacia) )?(?:[a-z]{2,}(?:ar|er|ir|arlo|erlo)|[a-z]+(?:aba|ia)|[a-z]{3,}(?:ed|ing))\b/;
const filas = (d: Datos, k: string): Fila[] => (Array.isArray(d[k]) ? (d[k] as Fila[]) : []);
const vacio = (v?: string) => !v || v === "-";
/** «De Upala», «living in Jacó», «Curridabat»: where they live, when that place exists. */
function dondeVive(s: string): string {
  const con = /^\s*(?:(?:yo\s+)?(?:soy|vivo)\s+(?:de|en)|de|i\s+live\s+in|(?:i['’]?m\s+)?(?:living|based)\s+in|(?:i['’]?m\s+)?from)\s+(\p{Lu}[\p{L}\s]{2,50})$/iu.exec(s)?.[1], x = sinPunto(con ?? s).replace(/\s+centro$/i, ""), l = /^\p{Lu}/u.test(x) ? lugarDe(x) : null; if (!l) return "";
  const n = plano(x), suyo = plano(l.etiqueta); return suyo.startsWith(n) || n.startsWith(plano(l.canton ?? l.provincia)) || con && n.split(" ").some((w) => w.length > 3 && suyo.includes(w)) ? mayuscula(x) : "";
}
/** «Habilidades: Excel, inventarios», pasted from another résumé. */
const ROTULO = /^\s*(experiencia(?:\s+laboral)?|(?:work\s+)?experience|estudios|educaci[oó]n|formaci[oó]n|education|habilidades|skills|idiomas|languages|puesto|position|otros|others?)\s*:\s*/i;
/** «Cocino en una escuela»: what they do, not the name of a position. */
const sinVerbo = (t: Trabajo): Trabajo => (/^\p{L}+o$/u.test(t.puesto) && !pareceCargo(t.puesto) ? { ...t, puesto: "", funciones: [t.puesto, t.funciones].filter(Boolean).join(". ") } : t);
const filaDe = (t: Trabajo): Fila => ({ ...(t.puesto ? { puesto: t.puesto, lugar: t.lugar || "-" } : { lugar: t.lugar }), fechas: t.fechas || "-", funciones: t.funciones || "-" });
const sinIntro = (t: string) => sinPunto(t.replace(/^\s*(?:(?:y|and)\s+)?(?:yo\s+)?(?:soy|i am|i['’]m)\s+(?:(?:una?|an?|the)\s+)?/i, ""));

type Pieza = { va: "trabajos" | "estudios" | "idiomas" | "habilidades" | "ubicacion" | "puesto"; valor: Fila[] | string[] | string };
function pieza(s: string, d: Datos, trasNombre: boolean, ctx: ToolContext): Pieza | null {
  const rotulo = plano(ROTULO.exec(s)?.[1] ?? ""); s = s.replace(ROTULO, ""); const t = plano(s), partes = listaDicha(s, 6);
  if (/^(?:habilidades|skills)$/.test(rotulo)) return { va: "habilidades", valor: listaDicha(s) };
  // One alone, «Portuguese», can be where they are from.
  if (partes.length && partes.every((x) => IDIOMA.test(plano(x))) && (partes.length > 1 || /\s/.test(t) || rotulo)) return { va: "idiomas", valor: partes.map((x) => mayuscula(x.replace(/^(?:hablo|i speak)\s+/i, ""))) };
  const vive = /^\s*(?:yo\s+)?(?:vivo|resido|i live)\s+(?:en|in)\s+(\p{L}[\p{L}\s]{2,60})$/iu.exec(s)?.[1]; if (vive) return { va: "ubicacion", valor: mayuscula(vive) };
  const donde = dondeVive(s); if (donde) return txt(d.ubicacion) ? null : { va: "ubicacion", valor: donde };
  if (SABE.test(t)) return { va: "habilidades", valor: listaDicha(s.replace(/^\s*(?:y\s+)?(?:manejo|domino|s[eé]|i know(?: how to)?|i can)\s+/i, "")) };
  const h = HISTORIA.test(s), f = periodoEn(s).fechas, r = h || /\d{4}/.test(f) && !ESTUDIO.test(t) || f && !ESTUDIO.test(t) && pareceCargo(s.split(/,|\s(?:en|at|in)\s/)[0]) ? trabajosDichos(s).map(sinVerbo) : [];
  // «15 años en esto», «tengo 41 años»: neither is a job.
  if (r.length && r.every((x) => x.lugar && !/^(?:esto|eso|this|that|total|lo mismo)$/i.test(x.lugar) && (/\d{4}/.test(x.fechas) || !x.puesto || pareceCargo(x.puesto)))) return { va: "trabajos", valor: r.map(filaDe) };
  if (h) return null;
  // «Electricista, 5 años por mi cuenta, estudié en el INA»: several things, one by one.
  if (ESTUDIO.test(t) && s.split(/,\s*/).length > 2 && !s.split(/,\s*/).slice(0, 2).some((x) => ESTUDIO.test(plano(x)))) return null;
  if (ESTUDIO.test(t)) { const e = estudiosDichos(s, Number(ctx.today.date.slice(0, 4)), ctx.locale === "en"); return e.length ? { va: "estudios", valor: e.map((f) => ({ lugar: "-", fechas: "-", ...f, leido: "1" })) } : null; }
  const x = sinPunto(sinIntro(s).replace(/^(?:de|como|as)\s+/i, "").replace(/\s+(?:por\s+favor|porfa\w*|please|pls)$/i, "")); return t.split(" ").length <= 7 && !/\d|,/.test(x) && (trasNombre && /^\p{Ll}/u.test(x) && !/^(?:living|based|licensed|native|nativ[oa]|from)\b/.test(plano(x)) || pareceCargo(x) || /^\s*(?:soy|i am|i['’]m)\s+(?!from\b|de\b)/i.test(s)) && !txt(d.puesto) ? { va: "puesto", valor: mayuscula(una(x, 120)) } : null;
}
/** «Kattia Mena, cajera. Trabajé en… 8888 1290»: everything that was pasted, each thing in its place, and what had none. */
export function repartir(texto: string, d0: Datos, ctx: ToolContext): { datos: Datos; cosas: number; sobra: string[] } {
  const d: Datos = { ...d0 }, sobra: string[] = []; let cosas = 0, resto = texto;
  const correo = CORREO.exec(resto)?.[0]; if (correo) { d.correo = correo.toLowerCase(); resto = resto.replace(correo, " "); cosas++; }
  resto = resto.replace(/(?<!\d)(?:\+?506[\s-]?)?([2-8]\d{3})[\s-]?(\d{4})(?!\d)/g, (x, a: string, b: string) => { if (/^(?:19|20)/.test(a)) return x; if (d.telefono === a + b) return " "; d.telefono = a + b; cosas++; return " "; });
  resto = resto.replace(/\b(?:(?:mi|my)\s+)?(?:tel[eé]fono|tel|cell?(?:ular)?|whats?app|correo|e-?mail|phone(?: number)?|number)\b\s*(?:(?:es|is|:)\s*)?(?=\s*(?:[,.;]|$|(?:y|and)\b))/gi, " ").replace(/[ \t]+/g, " ").replace(/(?:\s*[,;])+(\s*[,;.])/g, "$1").replace(/^[\s,;.]+|[\s,;]+$/g, "");
  const suyo = nombreYResto(resto) ?? (() => { const [uno, ...mas] = resto.split(/,\s*/); if (mas.length && clasificarNombre(uno) === "nombre" && dondeVive(mas[0])) return { nombre: sinPunto(uno), resto: mas.join(", ") }; const m = /^([^.\n]{4,80})[.\n]\s*(\S[\s\S]*)$/.exec(resto), n = nombrePropio(m?.[1] ?? resto) || ((cosas || m && HISTORIA.test(m[2])) && clasificarNombre(m?.[1] ?? resto) === "nombre" ? sinGritar(sinPunto(m?.[1] ?? resto)) : ""); return n ? { nombre: n, resto: m?.[2] ?? "" } : null; })();
  if (suyo) { d.nombre = suyo.nombre; resto = suyo.resto; cosas++; }
  const pon = (p: Pieza) => { cosas++; if (typeof p.valor === "string") d[p.va] = p.valor; else if (p.va === "trabajos" || p.va === "estudios") d[p.va] = [...filas(d, p.va), ...(p.valor as Fila[])].slice(0, 12); else d[p.va] = [...new Set([...lista(d[p.va]), ...(p.valor as string[])])].slice(0, 10); };
  let tras = !!suyo;
  for (const s of resto.split(/\.\s+(?=\S)|[;\n]+|,\s+(?:y\s+|and\s+)?(?=(?:vivo|resido|i live|living|based|hablo|i speak)\s)/i).map(sinPunto).filter((x) => /\p{L}{2}/u.test(x) && !/^(?:o sea|es|is)$/i.test(x))) {
    const p = pieza(s, d, tras, ctx);
    if (p) pon(p);
    else for (const x of s.split(/,\s*/).map(sinPunto).filter(Boolean)) { const q = pieza(x, d, tras, ctx); if (q) pon(q); else sobra.push(x); tras = false; }
    tras = false;
  }
  return { datos: d, cosas, sobra };
}
const VACILA = /^\s*(?:(?:y|no|ay|uy|perd[oó]n|disculpe|me\s+equivoqu[eé]|en\s+realidad|mejor|actually|sorry|wait|oops|i\s+was\s+wrong|i\s+made\s+a\s+mistake|and)(?![\p{L}])[\s,.:;]*)+/iu;
/** «Los años son 2018 a 2022», «el puesto es chofer, no bodeguero», «the studio is called…»: a late correction. */
function corregido(texto: string, d: Datos): Datos | null {
  const s = sinPunto(texto.replace(VACILA, "")), t = plano(s), trabajos = filas(d, "trabajos"), uno = trabajos.length === 1 ? 0 : -1;
  const p = /^(?:(?:el|mi|the|my)\s+)?(?:puesto|cargo|oficio|position|job title)(?:\s+que\s+busco|\s+i\s+want)?\s+(?:es|era|is|should\s+be|ser[ií]a)\s+(.{3,80}?)(?:\s*,?\s+(?:no|not)\s+.+)?$/i.exec(s)?.[1];
  if (p && !/\d/.test(p)) return { ...d, puesto: mayuscula(sinPunto(p.replace(/^(?:de|an?|una?)\s+/i, ""))) };
  const nombrado = trabajos.findIndex((x) => (plano(`${x.puesto ?? ""} ${x.lugar ?? ""}`).match(/[a-z]{4,}/g) ?? []).some((w) => t.includes(w))), i = nombrado >= 0 ? nombrado : uno;
  if (i >= 0 && /^(?:(?:los|las|the|en|at)\s+)?(?:anos|fechas|years|dates)\b.*\b(?:son|eran|fueron|es|are|were|is)\b/.test(t)) { const f = periodoEn(s).fechas; if (/\d{4}/.test(f)) return { ...d, trabajos: trabajos.map((x, k) => (k === i ? { ...x, fechas: f } : x)) }; }
  const l = /^(?:(?:el|la|the|my|mi)\s+)?(\p{L}{3,20})(?:\s+(?:donde\s+trabaj\p{L}+|where\s+i\s+worked))?\s+(?:se\s+llama(?:ba)?|(?:is|was)\s+called|es|era|is|was)\s+(\p{Lu}.{1,80}?)(?:\s*,\s*(?:no|not)\s+.+)?$/iu.exec(s);
  if (l) { const [suyo, ...mas] = l[2].split(/,\s*/), f = periodoEn(mas.join(", ")).fechas, oficio = mas.find((x) => pareceCargo(x)), con = (x: Fila): Fila => ({ ...x, lugar: mayuscula(sinPunto(suyo)), ...(f ? { fechas: f } : {}), ...(oficio ? { puesto: mayuscula(sinPunto(oficio)) } : {}) }), n = plano(l[1]), k = trabajos.findIndex((x) => plano(x.lugar ?? "").split(" ").includes(n)), cual = k >= 0 ? k : /^(?:lugar|empresa|negocio|local|place|company|business|employer|restaurante?|hotel|tienda|store|shop)$/.test(n) ? uno : -1; if (cual >= 0) return { ...d, trabajos: trabajos.map((x, j) => (j === cual ? con(x) : x)) }; }
  return null;
}
export async function reglasDeCv(texto: string, d: Datos, ctx: ToolContext, { clave, fila, otra, inicio }: { clave: string | null; fila: Fila | null; otra: boolean; inicio: boolean }): Promise<Reglas | null> {
  const t = plano(sinPunto(texto)).replace(/['’]/g, ""), limpio = sinPunto(texto), sin = (k: string): Datos => { const { [k]: _, ...x } = d; void _; return x; };
  const contacto = (k: string, v: string): Datos => { const fuera = txt(d.sin_contacto).split(",").filter((x) => x && x !== k), x = { ...sinCorregir(d), [k]: v }; if (fuera.length) x.sin_contacto = fuera.join(","); else delete (x as Datos).sin_contacto; return x; };
  if (clave === "correccion") { const v = valorCorrecto(txt(d.corrige), texto); return v ? { datos: contacto(txt(d.corrige), v) } : null; }
  const mal = loQueEstaMal(texto);
  if (mal) {
    if (seVuelveAPedir(mal.dato)) { const v = valorCorrecto(mal.dato, texto); if (v && mal.dato !== "nombre") return { datos: contacto(mal.dato, v), sigue: "igual" }; return { datos: { ...d, corrige: mal.dato, ...(mal.dato === "nombre" ? {} : { sin_contacto: [...new Set([...txt(d.sin_contacto).split(",").filter(Boolean), mal.dato])].join(",") }) }, reabre: "correccion" }; }
    if (mal.dato === "puesto" && !/\w/.test(mal.resto)) return { datos: sin("puesto"), reabre: "puesto" };
    const l = filas(d, "trabajos"); if ((mal.dato === "fechas" || mal.dato === "lugar") && l.length === 1 && !fila) { const { [mal.dato]: _, ...x } = l[0]; void _; const p = periodoEn(mal.resto).fechas; return { datos: { ...d, trabajos: [mal.dato === "fechas" && p ? { ...x, fechas: p } : x] } }; }
  }
  // «¿Es su nombre o el puesto?»
  if (clave === "es_nombre") {
    const n = txt(d.nombre_dudoso), x = sin("nombre_dudoso");
    if (/\b(?:nombre|name)\b/.test(t)) return { datos: { ...x, nombre: sinGritar(n) } };
    if (/\b(?:lugar|empresa|donde|place|company|where)\b/.test(t)) return { datos: { ...x, trabajos: [...filas(d, "trabajos"), { lugar: n }] } };
    if (/\b(?:puesto|position|trabajo|job|oficio|trade)\b/.test(t)) return { datos: txt(d.puesto) ? { ...x, trabajos: [...filas(d, "trabajos"), { puesto: n }] } : { ...x, puesto: n } };
    return pareceCargo(limpio) && t.split(" ").length <= 5 ? { datos: { ...x, nombre: n, puesto: mayuscula(limpio) } } : null;
  }
  const trabajos = filas(d, "trabajos"), ultimo = trabajos.at(-1), conUltimo = (x: Fila): Datos => ({ ...d, trabajos: [...trabajos.slice(0, -1), { ...ultimo, ...x }] });
  if (clave === "suelto_es") {
    const s = txt(d.suelto), x = sin("suelto");
    if (/^(?:otro|another|it was another|es otro|un trabajo|a job)\b/.test(t)) return { datos: { ...x, trabajos: [...trabajos, { puesto: s }] } };
    if (/\b(?:hacia|did|hice|ahi|there)\b/.test(t) && ultimo) return { datos: { ...x, trabajos: [...trabajos.slice(0, -1), { ...ultimo, funciones: s }] } };
    return /^(?:no|ningun\w*|neither|nada|omitir|skip|none|olvidelo|forget it)\b/.test(t) ? { datos: x, sigue: { otra: "trabajos" } } : null;
  }
  const c = corregido(texto, d); if (c) return { datos: c, sigue: "igual" };
  if (fila) return null;
  if (!txt(d.puesto) && clave === "puesto" || inicio && !d.nombre_dudoso) {
    const suyo = sinPresentar(inicio ? sinPunto(texto.replace(/^.*?\b(?:curr[ií]culum|curr[ií]culo|cv|hoja de vida|r[eé]sum[eé])\b[\s:,.]*/i, "").replace(/^(?:de|para|for|of)\s+/i, "")) : limpio), n0 = clasificarNombre(suyo), n = inicio && n0 !== "nombre" ? null : n0;
    if (n === "nombre") return { datos: { ...d, nombre: sinGritar(suyo) }, aviso: dicho("Es el nombre que llevará el currículum.", "That is the name the resume will carry.") };
    if (n === "duda") return { datos: { ...d, nombre_dudoso: suyo }, reabre: "es_nombre" };
  }
  const cuerpo = inicio ? texto.replace(/^.*?\b(?:curr[ií]culum|curr[ií]culo|cv|hoja de vida|r[eé]sum[eé])\b[\s:,.]*/i, "") : texto;
  // A name where a job was asked: whose it is, before it is kept as a position.
  if (clave === "trabajos" && !txt(d.nombre) && clasificarNombre(limpio) === "nombre") return { datos: { ...d, nombre_dudoso: limpio }, reabre: "es_nombre" };
  if (cuerpo.trim().split(/\s+/).length >= 2) {
    const r = repartir(cuerpo, d, ctx), nuevos = r.datos.nombre !== d.nombre || r.datos.telefono !== d.telefono || r.datos.correo !== d.correo;
    if (r.cosas >= 2 || r.cosas === 1 && nuevos && clave !== null && (r.sobra.length === 0 || r.datos.nombre !== d.nombre)) return { datos: r.datos, ...(r.sobra.length ? { aviso: dicho(`Esto no lo agregué porque no supe a qué dato corresponde: "${r.sobra.join(", ")}". Puede decírmelo de otra forma.`, `I did not add this because I could not tell what it is: "${r.sobra.join(", ")}". You can say it another way.`) } : {}) };
  }
  if (clave === "trabajos" && otra && ultimo && !/^(?:si|no|yes|ya|listo|omitir|skip|done|continue|sigamos)\b/.test(t)) {
    const p = periodoEn(texto);
    if (/\d{4}/.test(p.fechas) && !/\p{L}{3}/u.test(p.resto)) return { datos: conUltimo({ fechas: p.fechas }), sigue: "igual" };
    // «Estoy ahí desde el 2020 y sigo».
    if (/\d{4}/.test(p.fechas) && t.split(" ").length <= 10 && /^(?:(?:yo|i|im|i m) )?(?:estoy|estuve|sigo|trabaj\w+|am|was|still|have been|ive been|worked)\b.*\b(?:ahi|alli|there)\b/.test(t)) return { datos: conUltimo({ fechas: p.fechas }), sigue: "igual" };
    const r = trabajosDichos(texto), solo = !p.fechas && !r.some((x) => x.lugar);
    if (solo && HACIA.test(t) && vacio(ultimo.funciones)) return { datos: conUltimo({ funciones: mayuscula(limpio) }), sigue: "igual" };
    if (solo && t.split(" ").length <= 8 && !pareceCargo(limpio) && vacio(ultimo.funciones) && !IDIOMA.test(t) && !ESTUDIO.test(t) && !SABE.test(t) && !/^(?:eso es todo|nada mas|thats all|despues|luego|later|ill|i will)\b/.test(t)) return { datos: { ...d, suelto: mayuscula(limpio) }, reabre: "suelto_es" };
  }
  // «First aid, cooking» where a course is asked: what they can do, which claims less than a study.
  if (clave === "estudios" && otra) { const x = listaDicha(texto).map((y) => mayuscula(y.replace(/^(?:yo\s+)?(?:s[eé]|manejo|domino|i\s+know(?:\s+how\s+to)?|i\s+can)\s+(?=\p{L})/iu, ""))); if (x.length > 1 && !ESTUDIO.test(t) && !/\d/.test(t) && !x.some((y) => IDIOMA.test(plano(y))) && !/^(?:si|no|yes)\b/.test(t)) return { datos: { ...d, habilidades: [...new Set([...lista(d.habilidades), ...x])].slice(0, 10) }, aviso: dicho("Lo puse en habilidades. Si son cursos, dígame dónde los llevó.", "I put it under skills. If they are courses, tell me where you took them."), sigue: "igual" }; }
  // «Fluent», after the languages: their level, not a skill.
  if (NIVEL_SOLO.test(t) && lista(d.idiomas).length && clave !== "nivel") { const l = lista(d.idiomas), n = limpio.toLowerCase(); return { datos: { ...d, idiomas: l.map((x) => (/\s/.test(x.trim()) ? x : `${x} (${n})`)) }, sigue: "igual" }; }
  return null;
}
