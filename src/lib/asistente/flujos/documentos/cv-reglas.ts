import type { Datos, Fila, Reglas } from "@/lib/asistente/flujos/tipos";
import type { ToolContext } from "@/lib/asistente/types";
import { CORREO, cargoSinGritar, dicho, lista, mayuscula, nombrePropio, plano, sinGritar, sinPunto, txt, una } from "./_comun";
import { enVezDe, loQueEstaMal, seVuelveAPedir, sinCorregir, valorCorrecto } from "./correccion";
import { estudiosDichos } from "./estudios";
import { abreCorrido, APERTURA, CON_QUIEN, cortarCorrido, DESPIDO, nombreEnMedio, SIN_EMPLEO, sinMuletillas } from "./corrido";
import { cambiarPor, datosPropios } from "./cv";
import { esFuncion, listaDicha, periodoEn, trabajosDichos, type Trabajo } from "./historia";
import { IDIOMA_DICHO, idiomaConNivel } from "./lector";
import { lugarDe } from "@/lib/asistente/tools/buscar/entender";
import { clasificarNombre, nombreYResto, pareceCargo, sinPresentar } from "./nombres";

/**
 * THE RÉSUMÉ WHEN THE MODEL DOES NOT ANSWER (24-Dec-2026): each fact of a message in its own place, only the ones the rules are sure of.
 * What they are not sure of is asked or said back; it is never kept somewhere else. Pure.
 */
const IDIOMA = /^(?:(?:hablo|i speak) )?(?:espanol|ingles|frances|portugues|italiano|aleman|mandarin|lesco|english|spanish|french|portuguese|german|italian)\b/;
const NIVEL_SOLO = /^(?:(?:soy|i am|im|muy|very) )*(?:nativ[oa]|native|basic[oa]?|intermedi[oa]|intermediate|avanzad[oa]|advanced|fluid[oa]|fluent|bilingue|bilingual|[abc][12])$/;
const ESTUDIO = /\b(?:bachiller\w*|bachi|noveno|octavo|septimo|sexto|decimo|undecimo|primaria|secundaria|diplomado|licenciatura|maestria|universidad|high school|college|bachelor\w*|degree|diploma|certified|certificad[oa]|certification|certificate|curso|course|graduad[oa]|graduated|tecnico (?:medio|en)|estudi(?:e|o|ante)|studied|ina)\b/;
const HISTORIA = /^(?:(?:pues|bueno|yo|y|and|tambien|also|antes|luego|despu[eé]s|ahora|actualmente|then|before that)\s+)*(?:h?e trabajado|trabaj[eoé]|labor[eé]|estuve (?:en|trabajando)|i(?: have|'ve)? worked|worked)(?!\p{L})/iu;
const GERUNDIO = /^(?:(?:pues|bueno|yo|i|siempre|toda la vida)\s+)*(?:(?:h?e|have|['’]ve)\s+)?(?:trabaj(?:ado|[eoé])|worked|been\s+working)\s+(?!en\b|de\b|at\b|as\b)(\p{L}+(?:ndo|ing)(?!\p{L}).*?)(?:\s+(?:toda\s+(?:la|mi)\s+vida|siempre|all\s+my\s+life))?$/iu;
const SABE = /^(?:(?:y|and|tambien|also) )*(?:manejo|se [a-z]+(?:ar|er|ir)|domino|i know|i can|licencia|driver)\b/;
/** What was done there, never another job: «contestar llamadas y archivar», «answered phones». */
const HACIA = /^(?:(?:yo|i|me encargaba de|hacia) )?(?:[a-z]{2,}(?:ar|er|ir|arlo|erlo)|[a-z]+(?:aba|ia)|[a-z]{3,}(?:ed|ing))\b/;
const filas = (d: Datos, k: string): Fila[] => (Array.isArray(d[k]) ? (d[k] as Fila[]) : []);
const vacio = (v?: string) => !v || v === "-";
/** «De Upala», «living in Jacó», «Curridabat»: where they live, when that place exists. */
function dondeVive(s: string): string {
  s = s.replace(/\s+(?:y|and)(?:\s+(?:el|la|mi|my|the))?\s*$/iu, "");
  const con = /^\s*(?:(?:yo\s+)?(?:soy|vivo)\s+(?:de|en)|de|i\s+live\s+in|(?:i['’]?m\s+)?(?:living|based)\s+in|(?:i['’]?m\s+)?from)\s+(\p{Lu}[\p{L}\s]{2,50})$/iu.exec(s)?.[1], x = sinPunto(con ?? s).replace(/\s+centro$/i, ""), l = /^\p{Lu}/u.test(x) ? lugarDe(x) : null; if (!l) return "";
  const n = plano(x), suyo = plano(l.etiqueta); return suyo.startsWith(n) || n.startsWith(plano(l.canton ?? l.provincia)) || con && n.split(" ").some((w) => w.length > 3 && suyo.includes(w)) ? mayuscula(x) : "";
}
/** «Habilidades: Excel, inventarios», pasted from another résumé. */
const ROTULO = /^\s*(experiencia(?:\s+laboral)?|(?:work\s+)?experience|estudios|educaci[oó]n|formaci[oó]n|education|habilidades|skills|idiomas|languages|puesto|position|otros|others?)\s*:\s*/i;
/** «Cocino en una escuela»: what they do, not the name of a position. */
const sinVerbo = (t: Trabajo): Trabajo => (/^\p{L}+o$/u.test(t.puesto) && !pareceCargo(t.puesto) ? { ...t, puesto: "", funciones: [t.puesto, t.funciones].filter(Boolean).join(". ") } : t);
const filaDe = (t: Trabajo): Fila => limpia({ ...(t.puesto ? { puesto: t.puesto, lugar: t.lugar || "-" } : { lugar: t.lugar || "-" }), fechas: t.fechas || "-", funciones: t.funciones || "-" });
/** A position or a place that still carries the sentence around it was cut wrong: it is left empty and asked, never written. */
const CON_FRASE = /(?<!\p{L})(?:yo|soy|i|i['’]m|my|estuve|trabaj[eé]|empec[eé]|entr[eé]|started|worked|was|have|basically|diay|bueno|mire)(?!\p{L})/iu;
function limpia(f: Fila): Fila {
  const g: Fila = { ...f };
  // «Repartidor en moto para una pizzería»: the pizzería is the place.
  if (g.lugar) g.lugar = g.lugar.replace(/^(?:moto|carro|cami[oó]n|bicicleta)\s+para\s+(?:(?:una?|el|la)\s+)?(\p{L})/iu, (_, a: string) => a.toUpperCase());
  const hacia = /^(.{3,}?)\s+a\s+(\p{L}{3,}(?:ar|er|ir))$/iu.exec(g.lugar ?? "");
  if (hacia && (!g.funciones || g.funciones === "-")) { g.lugar = hacia[1]; g.funciones = mayuscula(hacia[2]!); }
  if (g.lugar) g.lugar = g.lugar.replace(/\s+(?:en|in|at|for|como|like|back|de|and|y)$/iu, "");
  for (const k of ["puesto", "lugar"] as const) if (g[k] && g[k] !== "-" && (CON_FRASE.test(g[k]!) || g[k]!.split(/\s+/).length > 8)) g[k] = "-";
  // «Sunset Grill in Jaco»: the business and its town, not a position.
  if (g.puesto && g.puesto !== "-" && g.lugar && g.lugar !== "-" && !pareceCargo(g.puesto) && /^\p{Lu}.*\p{Lu}/u.test(g.puesto) && lugarDe(g.lugar)) { g.lugar = `${g.puesto}, ${g.lugar}`; g.puesto = "-"; }
  return g;
}
const sinIntro = (t: string) => sinPunto(t.replace(/^\s*(?:(?:y|and)\s+)?(?:yo\s+)?(?:soy|i am|i['’]m)\s+(?:(?:una?|an?|the)\s+)?/i, ""));

type Pieza = { va: "trabajos" | "estudios" | "idiomas" | "habilidades" | "ubicacion" | "puesto"; valor: Fila[] | string[] | string };
function pieza(s: string, d: Datos, trasNombre: boolean, ctx: ToolContext): Pieza | null {
  const rotulo = plano(ROTULO.exec(s)?.[1] ?? ""); s = s.replace(ROTULO, ""); const t = plano(s), partes = listaDicha(s, 6);
  if (/^(?:habilidades|skills)$/.test(rotulo)) return { va: "habilidades", valor: listaDicha(s) };
  // One alone, «Portuguese», can be where they are from.
  if (partes.length && partes.every((x) => IDIOMA.test(plano(x))) && (partes.length > 1 || /\s/.test(t) || rotulo)) return { va: "idiomas", valor: partes.map((x) => mayuscula(x.replace(/^(?:hablo|i speak)\s+/i, ""))) };
  const vive = /^\s*(?:yo\s+)?(?:vivo|resido|i live)\s+(?:en|in)\s+(\p{L}[\p{L}\s]{2,60})$/iu.exec(s)?.[1]; if (vive) return { va: "ubicacion", valor: mayuscula(vive.replace(/\s+(?:y|and)(?:\s+(?:el|la|mi|my|the))?\s*$/iu, "")) };
  const donde = dondeVive(s); if (donde) return txt(d.ubicacion) ? null : { va: "ubicacion", valor: donde };
  if (DESPIDO.test(s)) {
    const fin = /\b((?:19|20)\d\d)\b/.exec(s)?.[1], l = filas(d, "trabajos"), ultimo = l.at(-1);
    if (fin && ultimo && !/–|hasta|until/.test(ultimo.fechas ?? "")) d.trabajos = [...l.slice(0, -1), { ...ultimo, fechas: /^(?:\d\d\/)?\d{4}$/.test(ultimo.fechas ?? "") ? `${ultimo.fechas} – ${fin}` : `${dicho("hasta", "until")[ctx.locale]} ${fin}` }];
    return { va: "habilidades", valor: [] };
  }
  // «En pandemia estuve sin trabajo»: said, and in no part of the résumé.
  if (SIN_EMPLEO.test(t) && !/\b(?:trabaje|worked|estoy|trabajo|entre|empece|started|joined) (?:en|at|a|for|como|as)\b/.test(t)) return { va: "habilidades", valor: [] };
  const propio = /^(?:(?:y|and|ahora|actualmente|now)\s+)*(?:(?:yo\s+)?tengo\s+mi\s+propi[oa]\s+(\p{L}+)|(?:i(?:['’]?m)?\s+)?(?:am\s+)?(?:on\s+my\s+own|self[- ]employed)|(?:(?:yo\s+)?(?:estoy|trabajo|hago\s+trabajos)\s+)?(?:por\s+mi\s+cuenta|independiente))(?!\p{L})\s*(.*)$/iu.exec(s);
  if (propio) { const lugar = propio[1] ? mayuscula(`${propio[1]} propi${/a$/i.test(/propi(.)/i.exec(s)![1]) ? "a" : "o"}`) : /cuenta|independiente/i.test(s) ? "Por cuenta propia" : "Self-employed"; return { va: "trabajos", valor: [{ lugar, fechas: periodoEn(propio[2]).fechas || (/^(?:y\s+|and\s+)?(?:ahora|actualmente|now)\b/i.test(s) ? "Present" : "-"), funciones: "-" }] }; }
  // «Antes repartía gas en moto»: what they did before, with no employer said.
  const antes = /^(?:(?:y|and)\s+)?antes\s+(\p{L}+(?:aba|[ií]a)\s+.+)$/iu.exec(s)?.[1];
  if (antes && !/\d{4}/.test(antes)) return { va: "trabajos", valor: [{ lugar: "-", fechas: "-", funciones: mayuscula(antes) }] };
  const licencia = /^(?:(?:y|and)\s+)?tengo\s+(licencia\s+.{2,60})$/iu.exec(s)?.[1];
  if (licencia) return { va: "habilidades", valor: [mayuscula(licencia)] };
  const haciendo = /^(?:(?:so|and|then)\s+)?(?:i\s+)?(?:started(?:\s+out)?|was)\s+(\p{L}+ing(?:\s+(?!at\s|in\s)\p{L}+)?)\s+(?:at|in)\s+(?:a\s+place\s+called\s+)?(.{2,80})$/iu.exec(s);
  if (haciendo) { const p = periodoEn(haciendo[2]!); return { va: "trabajos", valor: [{ lugar: sinPunto(p.resto), fechas: p.fechas || "-", funciones: mayuscula(haciendo[1]!) }] }; }
  const abierto = APERTURA.exec(s);
  if (abierto) {
    const p = periodoEn(s), sigue = /\b(?:sigo|todavia estoy|estoy todavia|ahi estoy|still (?:there|here))\b|^(?:(?:y|and) )?(?:ahora|actualmente|now)\b/.test(t), suyo = trabajosDichos(`${/\bat\b|started|joined/i.test(abierto[0]) ? "at" : "en"} ${p.resto.replace(APERTURA, "").replace(/\s+(?:y\s+sigo(?:\s+ah[ií])?|y\s+(?:ah[ií]\s+)?estoy(?:\s+todav[ií]a)?|y\s+todav[ií]a\s+estoy(?:\s+ah[ií])?|and\s+(?:i\s+am\s+)?still\s+there)\s*$/iu, "")}`)[0];
    if (suyo?.lugar && !/^(?:el|la|the)?\s*(?:\d|pandemia)/i.test(suyo.lugar)) { const f = p.fechas || suyo.fechas; return { va: "trabajos", valor: [filaDe({ ...suyo, fechas: sigue ? (/^(?:\d{2}\/)?\d{4}$/.test(f) ? `${f} – Present` : f || "Present") : f })] }; }
  }
  const primero = /^(?:primero|first)\s+(?:(?:como|as|de)\s+)?(\p{L}+)\s+(?:en|at)\s+(?:(?:el|la|un|una|the|a)\s+)?(\p{L}.{1,60})$/iu.exec(s);
  if (primero && pareceCargo(primero[1]!)) { const p = periodoEn(primero[2]!); return { va: "trabajos", valor: [{ puesto: mayuscula(primero[1]!), lugar: mayuscula(sinPunto(p.resto)), fechas: p.fechas || "-", funciones: "-" }] }; }
  const comidas = /^(?:(?:y|and)\s+)?hice\s+(comidas?)\s+en\s+(?:(?:una?|el|la)\s+)?(.+)$/iu.exec(s);
  if (comidas) return { va: "trabajos", valor: [{ lugar: mayuscula(comidas[2]), fechas: "-", funciones: mayuscula(comidas[1]) }] };
  const conQuien = CON_QUIEN.exec(s);
  if (conQuien) {
    const r = trabajosDichos(s.slice(conQuien[0].length)).map(sinVerbo);
    // «Pegando block»: with no place either, what was done is not a position.
    const x = r.length === 1 && /^\p{L}{2,}(?:ando|iendo)\s/iu.test(r[0].puesto) ? { ...r[0], puesto: "", funciones: [r[0].puesto, r[0].funciones].filter(Boolean).join(". ") } : r[0];
    if (r.length === 1 && (x.fechas || x.funciones)) return { va: "trabajos", valor: [filaDe({ ...x, lugar: "" })] };
  }
  let ahi = /^(?:(?:y|and)\s+)?ah[ií]\s+(.+)$/iu.exec(s)?.[1]; const l = filas(d, "trabajos");
  if (ahi && l.length) {
    // «Ahí soldaba portones hasta el 2018»: the year is when that job ended.
    const fin = /\s+hasta\s+(?:el\s+)?((?:19|20)\d\d)\s*$/iu.exec(ahi), antes = l.at(-1)!.fechas ?? "";
    if (fin) ahi = ahi.slice(0, fin.index);
    d.trabajos = l.map((x, i) => (i === l.length - 1 ? { ...x, ...(fin && /^(?:\d\d\/)?\d{4}$/.test(antes) ? { fechas: `${antes} – ${fin[1]}` } : {}), funciones: vacio(x.funciones) ? mayuscula(ahi!) : `${x.funciones}. ${mayuscula(ahi!)}` } : x));
    return { va: "habilidades", valor: [] };
  }
  if (SABE.test(t)) return { va: "habilidades", valor: listaDicha(s.replace(/^\s*(?:y\s+)?(?:manejo|domino|s[eé]|i know(?: how to)?|i can)\s+/i, "")) };
  const h = HISTORIA.test(s), f = periodoEn(s).fechas, r = h || /\d{4}/.test(f) && !ESTUDIO.test(t) || f && !ESTUDIO.test(t) && pareceCargo(s.split(/,|\s(?:en|at|in)\s/)[0]) ? trabajosDichos(s).map(sinVerbo) : [];
  // «Trabajé cuidando una señora mayor de 2012 a 2019»: what they did and when, with no employer said.
  if (h && r.length && r.every((x) => (x.lugar || x.funciones) && /\d{4}/.test(x.fechas))) return { va: "trabajos", valor: r.map(filaDe) };
  // «15 años en esto», «tengo 41 años»: neither is a job.
  if (r.length && r.every((x) => x.lugar && !/^(?:esto|eso|this|that|total|lo mismo)$/i.test(x.lugar) && (/\d{4}/.test(x.fechas) || !x.puesto || pareceCargo(x.puesto)))) return { va: "trabajos", valor: r.map(filaDe) };
  if (h) return null;
  // «Electricista, 5 años por mi cuenta, estudié en el INA»: several things, one by one.
  if (ESTUDIO.test(t) && s.split(/,\s*/).length > 2 && !s.split(/,\s*/).slice(0, 2).some((x) => ESTUDIO.test(plano(x)))) return null;
  if (ESTUDIO.test(t)) { const e = estudiosDichos(s, Number(ctx.today.date.slice(0, 4)), ctx.locale === "en"); return e.length ? { va: "estudios", valor: e.map((f) => ({ lugar: "-", fechas: "-", ...f, leido: "1" })) } : null; }
  const x = sinPunto(sinIntro(s).replace(/^(?:de|como|as)\s+/i, "").replace(/\s+(?:por\s+favor|porfa\w*|please|pls)$/i, "")); return t.split(" ").length <= 7 && !/\d|,/.test(x) && (trasNombre && /^\p{Ll}/u.test(x) && !/^(?:living|based|licensed|native|nativ[oa]|from)\b/.test(plano(x)) || pareceCargo(x) || /^\s*(?:soy|i am|i['’]m)\s+(?!from\b|de\b)/i.test(s)) && !txt(d.puesto) && !/^(?:y|and)\s|(?<!\p{L})(?:he sido|i(?:['’]ve)? been)(?!\p{L})/iu.test(x) ? { va: "puesto", valor: cargoSinGritar(mayuscula(una(x, 120))) } : null;
}
/** «Kattia Mena, cajera. Trabajé en… 8888 1290»: everything that was pasted, each thing in its place, and what had none. */
export function repartir(texto: string, d0: Datos, ctx: ToolContext, clave: string | null = null): { datos: Datos; cosas: number; sobra: string[] } {
  const d: Datos = { ...d0 }, sobra: string[] = []; let cosas = 0, resto = sinMuletillas(texto);
  const correo = CORREO.exec(resto)?.[0]; if (correo) { d.correo = correo.toLowerCase(); resto = resto.replace(correo, " "); cosas++; }
  resto = resto.replace(/(?<!\d)(?:\+?506[\s-]?)?([2-8]\d{3})[\s-]?(\d{4})(?!\d)/g, (x, a: string, b: string) => { if (/^(?:19|20)/.test(a)) return x; if (d.telefono === a + b) return " "; d.telefono = a + b; cosas++; return " "; });
  resto = resto.replace(/\b(?:(?:mi|my)\s+)?(?:tel[eé]fono|tel|cell?(?:ular)?|whats?app|correo|e-?mail|phone(?: number)?|number)\b\s*(?:(?:es|is|:)\s*)?(?=\s*(?:[,.;]|$|(?:y|and)\b))/gi, " ").replace(/[ \t]+/g, " ").replace(/(?:\s*[,;])+(\s*[,;.])/g, "$1").replace(/^[\s,;.]+|[\s,;]+$/g, "");
  // «Seguridad Delta, entré en 2021 y salí en 2024» where a job was asked: the place and its years, not a person.
  const corrido = clave !== "trabajos" && cortarCorrido(resto).length > 1 ? abreCorrido(resto) : null;
  if (corrido) { d.nombre = sinGritar(corrido.nombre); resto = corrido.resto; cosas++; if (corrido.puesto && !txt(d.puesto)) { d.puesto = corrido.puesto; cosas++; } }
  const enMedio = !corrido && resto.split(/\s+/).length > 20 ? nombreEnMedio(resto) : null;
  if (enMedio) { d.nombre = sinGritar(enMedio.nombre); resto = enMedio.resto; cosas++; }
  const conAnios = (r: string) => clave === "trabajos" && !HISTORIA.test(r) && /\d{4}/.test(periodoEn(r.split(/\.\s|\n/)[0]).fechas), nyr = corrido || enMedio ? null : nombreYResto(resto);
  const suyo = corrido || enMedio ? null : nyr ? (conAnios(nyr.resto) ? null : nyr) : (() => { const [uno, ...mas] = resto.split(/,\s*/); if (mas.length && clasificarNombre(uno) === "nombre" && dondeVive(mas[0])) return { nombre: sinPunto(uno), resto: mas.join(", ") }; const m = /^([^.\n]{4,80})[.\n]\s*(\S[\s\S]*)$/.exec(resto), n = nombrePropio(m?.[1] ?? resto) || ((cosas || m && HISTORIA.test(m[2])) && clasificarNombre(m?.[1] ?? resto) === "nombre" ? sinGritar(sinPunto(m?.[1] ?? resto)) : ""); return n ? { nombre: n, resto: m?.[2] ?? "" } : null; })();
  if (suyo) { d.nombre = suyo.nombre; resto = suyo.resto; cosas++; }
  const pon = (p: Pieza) => { cosas++; if (typeof p.valor === "string") d[p.va] = p.valor; else if (p.va === "trabajos" || p.va === "estudios") d[p.va] = [...filas(d, p.va), ...(p.valor as Fila[])].slice(0, 12); else d[p.va] = [...new Set([...lista(d[p.va]), ...(p.valor as string[])])].slice(0, 10); };
  let tras = !!suyo || !!corrido;
  for (const s of resto.split(/\.\s+(?=\S)|[;\n]+|,\s+(?:y\s+|and\s+)?(?=(?:vivo|resido|i live|living|based|hablo|i speak)\s)/i).flatMap(cortarCorrido).map(sinPunto).filter((x) => /\p{L}{2}/u.test(x) && !/^(?:o sea|es|is)$/i.test(x))) {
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
/** Studies told as a sentence, also the ones they are doing now: «estudio enfermería desde 2024», «I've been studying nursing». */
const ESTUDIA = /^(?:(?:yo|actualmente|ahora|ahorita|tambien|y|i|and|also|currently|now) )*(?:estudio (?!de |del |fotog|juridic|contable|dental|legal)[a-z]{3,}|(?:estoy|sigo) (?:estudiando|cursando|sacando|llevando)|estudie|curso (?:el|la|los|un|una|mi|primer|segundo|tercer|cuarto|quinto) |me gradue|(?:ive |have |ve )?been studying|(?:im |am |still )*studying|(?:(?:im|am|estoy) )?(?:in|en) (?:(?:\d{1,2}(?:th|o)?|sixth|seventh|eighth|ninth|tenth|eleventh|twelfth) grade|(?:quinto|sexto|septimo|setimo|octavo|noveno|decimo|undecimo) ano)|i got (?:a|my|an) (?:\w+ ){0,3}(?:certificate|certification|diploma|degree)|study [a-z]{3,}|studied|graduated|(?:soy |i am |im )?estudiante de [a-z]{4,}|certified [a-z]+(?: [a-z]+)? (?:19|20)\d\d|(?:trade|vocational|technical) school\b|tecnico (?:medio )?en (?:[a-z]+ ){1,3}(?:ina|ctp)\b)/;
const TITULO = /^(?:(?:tengo|saque|hice|termine) (?:el |un )?tecnico\b|(?:(?:tengo|saque|termine|llegue (?:a|hasta)|hice|i (?:have|finished|got)) )?(?:(?:el|la|un|una|a|my) )?(?:bachi(?:ller(?:ato)?)?|noveno|octavo|septimo|setimo|sexto|decimo|undecimo|primaria|secundaria|diplomado|licenciatura|maestria|high school|bachelor\w*|college degree|degree in|diploma|b\.?a\.? in|b\.?s\.? in|bsc|mba|master'?s?|associate'?s? degree|(?:\w+ ){1,3}(?:certificate|certification|teacher training))\b)/;
/** «Cocinar, limpiar y dar los medicamentos»: things they do. */
const QUE_HACE = /^(?!(?:bar|mujer|taller|bachiller|auxiliar|hogar)\b)[a-z]{2,}(?:ar|er|ir|arlo|arla|erlo)(?: |$)/;
/** What they can do or how they are, never the name of a position. */
const HABILIDAD = /^(?:(?:muy |buen[oa]? |very |good )*)(?:(?:manejo|dominio|uso|conocimientos?) (?:de|del|en)\b|(?:microsoft )?(?:excel|word|office|power ?point|outlook)\b|(?:canva|photoshop|illustrator|autocad|quickbooks|sap|computacion|computo|computer skills|typing)\b|puntual|responsab|responsib|honest|honrad|proactiv|organizad|organized|liderazgo|leadership|trabajo en equipo|team ?work|team player|fast learner|hard ?working|multitask|punctual|reliable|(?:permiso de )?portacion de armas|primeros auxilios|first aid|cpr\b|licencia|driver'?s? licen|(?:buena )?(?:atencion|trato|comunicacion) (?:al|con)|(?:good )?communication|(?:muy )?paciente\b|patient\b|(?:muy )?buen[oa] (?:con|para)\b|(?:very )?good (?:with|at)\b|friendly|amable)/;
/** Said and taken back, or an order: never copied as it is into a list. */
const ENREDADO = /\b(?:perdon|sorry|pero|but|vencio|vencid[oa]|expired|quite\w*|ponga\w*|agregue\w*|remove|dont|didnt|do not|no (?:ponga|quiero|es|era)|ah no|mejor|solo (?:el|la)|only the|de lo q\w*|lo que sea)\b/;
/** «Please don't include my age or a photo»: the résumé has neither. */
const SIN_ESE_DATO = /^(?:please |por favor |y |and )*(?:dont|do not|no) (?:me )?(?:include|put|add|mention|show|ponga|incluya|agregue|mencione)\b.*\b(?:age|photo|picture|birthday|marital|edad|fotos?|cedula|estado civil|fecha de nacimiento)\b/;
const SIN_ESTUDIOS = /^(?:(?:yo )?(?:no tengo|sin|no|i have no|i have not|i dont have|i dont have any|no hice|no saque) (?:ningun[oa]? |any )?(?:estudios?|studies|education|schooling|degree|titulos?)(?: formal(?:es)?)?|no estudie(?: nada)?|(?:nunca|never) (?:estudie|studied)|i (?:didnt|did not|never) (?:study|studied)(?: anything)?|(?:yo )?(?:no|nunca) fui (?:a la escuela|al colegio|al cole|a estudiar)|(?:i )?(?:didnt|did not|never) (?:go|went) to (?:school|college))$/;
const NIVEL_O_VERBO = /\b(?:hablo|se|i|speak|know|mi|my|idiomas?|languages?|is|es|nativ[oa]|native|basic[oa]?|intermedi[oa]|intermediate|avanzad[oa]|advanced|fluid[oa]|fluent(?:ly)?|bilingue|bilingual|conversacional|conversational|conversation|matern[oa]|mother|tongue|lengua|un|a|muy|very|poco|poquito|algo|little|bit|some|bien|good|well|de|of|en|in|perfect[oa]?|perfecto|nivel|level|regular|alto|bajo|high|low|medio|[abc][12])\b/g;
const soloIdiomas = (s: string): string[] => { const l = listaDicha(s, 6); return l.length && l.every((x) => { const p = plano(x), m = IDIOMA_DICHO.exec(p); return !!m && !p.replace(m[0], " ").replace(NIVEL_O_VERBO, " ").replace(/[^a-z]+/g, ""); }) ? l.flatMap(idiomaConNivel) : []; };
/** «Tengo colorimetría», «hago repostería», «I have CPR training»: something they know how to do, never a position or a place. */
const LO_TIENE = /^(?:(?:y|and|tambien|also|ademas)\s+)?(?:(?:yo\s+)?(tengo(?!\s+(?:\d|un\s|una\s|mi\s|que\s|como\s|hij|trabajo|\S+\s+(?:años|meses)))(?:\s+(?:experiencia|conocimientos?)\s+(?:en|de))?|hago|s[eé]\s+hacer|sé|se(?=\s+\p{L}+(?:ar|er|ir)(?!\p{L})))|(i\s+(?:do|can(?:\s+do)?|know(?:\s+how\s+to)?|have(?!\s+(?:\d|a\s|an\s|my\s|been\s|worked\s|no\s|\S+\s+(?:years|months)|(?:one|two|three|four|five)\s)))))\s+(?=\p{L})/iu;
const NO_ES_HABILIDAD = /\b(?:(?:19|20)\d\d|desde|since|(?:\d+|un|dos|tres|cuatro|cinco|one|two|three|four|five) (?:años|meses|years|months)|por mi cuenta|cuenta propia|propi[oa]|clientes?|trabajos?|on my own|freelance|for a living|estudi\w*|bachiller\w*|noveno|secundaria|universidad|high school|college|degree)\b|\b(?:en (?:una?|el|la)|at (?:a|the))\s/iu;
function habilidadesDichas(texto: string): { cosas: string[]; verbo: string } | null {
  const s = sinPunto(texto), m = LO_TIENE.exec(s);
  if (!m || s.split(/\s+/).length > 16 || /\?/.test(texto) || NO_ES_HABILIDAD.test(s) || ENREDADO.test(plano(s).replace(/['’]/g, "")) || /\b(?:please|say|diga|mencione)\b/i.test(s)) return null;
  const cosas = s.slice(m[0].length).split(/\s*(?:,|(?<!\p{L})(?:y|and)(?!\p{L}))\s*/u).map((x) => x.replace(/^(?:(?:tambi[eé]n|also)\s+)?(?:(?:yo\s+)?(?:tengo|hago|s[eé](?:\s+hacer)?|manejo)|i\s+(?:do|have|can|know))\s+/iu, "").replace(/^(?:usar|use|soy|i am|im)\s+/iu, "").trim()).filter((x) => x.length > 2 && !/^(?:todo|eso|everything|that)\b/iu.test(x));
  return cosas.length && cosas.every((x) => x.split(/\s+/).length <= 6) ? { cosas: cosas.map(mayuscula), verbo: (m[1] ?? m[2])!.toLowerCase() } : null;
}
/** «High school», «two years of college»: a study, wherever it is said. */
const NIVEL_SOLO_ESTUDIO = /^(?:(?:(?:i have|i did|i finished) )?(?:(?:one|two|three|four|\d) years? of (?:college|university)|(?:some )?college|high school(?: diploma)?)|(?:colegio|escuela|universidad) (?:complet[oa]|incomplet[oa]|sin terminar))$/;
/**
 * While a job is being told: what is not that job. Studies, languages and skills go to their own place and the job stays open; another
 * place with its years is another job, and never replaces the one that was being told.
 */
function ajenoAlTrabajo(texto: string, d: Datos, fila: Fila | null, indice: number | undefined, otra: boolean, ctx: ToolContext): Reglas | null {
  const t = plano(sinPunto(texto)).replace(/['’]/g, "").replace(/[^a-z0-9,. ]+/g, " ").replace(/\s+/g, " ").trim(), limpio = sinPunto(texto), l = filas(d, "trabajos"), i = indice !== undefined && l[indice] ? indice : -1;
  const con = (f: Fila): Fila[] => (i >= 0 ? l.map((y, n) => (n === i ? f : y)) : [...l, f]), sigue = "igual" as const;
  if (SIN_ESTUDIOS.test(t)) return { datos: d, omite: ["estudios"], ...(fila ? { sigue } : {}) };
  const idiomas = soloIdiomas(limpio); if (idiomas.length && !(fila && t.split(" ").length === 1 && fila.puesto && !fila.lugar)) return { datos: { ...d, idiomas: [...new Set([...lista(d.idiomas), ...idiomas])].slice(0, 6) }, sigue };
  // «Antes de eso estuve…», with no year: another job too, never the one that was being told.
  const dichos = /\d{4}/.test(periodoEn(texto).fechas) || /^\s*(?:y\s+)?(?:antes\s+de\s+eso|before\s+that)(?!\p{L})/iu.test(texto) ? trabajosDichos(texto) : [], uno = dichos.length === 1 ? dichos[0] : null;
  // «Escuela de Paraíso de 2015 a 2021, limpiando aulas»: they worked there.
  const enEscuela = !!uno?.lugar && !!uno.funciones && esFuncion(uno.funciones) && !/^(?:estudiando|cursando|sacando|studying|taking|learning)\b/i.test(uno.funciones);
  if ((ESTUDIA.test(t) || TITULO.test(t) && !(fila && fila.lugar === undefined && t.split(" ").length <= 4)) && !enEscuela) { const e = estudiosDichos(texto.replace(/^\s*(?:(?:yo|actualmente|ahora|ahorita|tambi[eé]n|y|i|and|also|currently|now)\s+)*(?:estudio|(?:i['’]?ve|have)\s+been\s+studying|(?:i['’]?m\s+|i\s+am\s+|still\s+)?studying|i\s+study|(?:estoy|sigo)\s+\p{L}+ando)\s+/iu, ""), Number(ctx.today.date.slice(0, 4)), ctx.locale === "en"); return e.length ? { datos: { ...d, estudios: [...filas(d, "estudios"), ...e].slice(0, 12) }, sigue } : null; }
  if (uno?.lugar && fila?.lugar && fila.lugar !== "-" && plano(uno.lugar) !== plano(fila.lugar) && !VACILA.test(texto.replace(/^\s*(?:y|and)\s+/i, "")) && !vacio(fila.fechas)) return { datos: { ...d, trabajos: [...con({ ...fila, puesto: fila.puesto ?? "-", funciones: fila.funciones ?? "-" }), Object.fromEntries(Object.entries(uno).filter(([, v]) => v)) as Fila].slice(0, 12) }, sigue: { otra: "trabajos" } };
  if (enEscuela && !fila) return { datos: { ...d, trabajos: [...l, Object.fromEntries(Object.entries(uno!).filter(([, v]) => v)) as Fila].slice(0, 12) }, sigue: { otra: "trabajos" } };
  if (dichos.length) return null;
  if (ENREDADO.test(t)) return null;
  const cosas = listaDicha(limpio), sabe = cosas.filter((x) => HABILIDAD.test(plano(x))), pidePuesto = !!fila && fila.puesto === undefined;
  if (sabe.length && !pareceCargo(cosas[0]) && (pidePuesto || !fila && (otra || sabe.length === cosas.length)) && !/\d{4}/.test(t)) return { datos: { ...d, habilidades: [...new Set([...lista(d.habilidades), ...cosas])].slice(0, 10) }, ...(fila || otra ? { sigue } : {}) };
  // «Coger café» where the position was asked: what they did, not what they were.
  if (pidePuesto && fila?.lugar && ctx.locale === "es" && t.split(" ").length > 1 && t.split(" ").length <= 12 && !pareceCargo(limpio) && QUE_HACE.test(t)) return { datos: { ...d, trabajos: con({ ...fila, puesto: "-", funciones: vacio(fila.funciones) || plano(fila.funciones!).split(" ").at(-1) === t.split(" ").at(-1) ? mayuscula(limpio) : `${fila.funciones}. ${mayuscula(limpio)}` }) }, sigue: { otra: "trabajos" } };
  // «I made cocktails and closed the register» where the position was asked: what they did.
  if (pidePuesto && fila?.lugar && vacio(fila.funciones) && t.split(" ").length <= 16 && /^i (?!worked|was|started)(?:[a-z]+ed|made|ran|took|sold|did|kept|drove|taught|built|cut|dealt|wrote) [a-z]/.test(t) && !pareceCargo(limpio)) return { datos: { ...d, trabajos: con({ ...fila, puesto: "-", funciones: mayuscula(limpio) }) }, sigue: { otra: "trabajos" } };
  // «Carpintería, pintura y fontanería» where the position there was asked: what they did there.
  if (pidePuesto && fila?.lugar && cosas.length > 2 && !cosas.some(pareceCargo) && vacio(fila.funciones)) return { datos: { ...d, trabajos: con({ ...fila, puesto: "-", funciones: mayuscula(limpio) }) }, sigue: { otra: "trabajos" } };
  return null;
}
export async function reglasDeCv(texto: string, d: Datos, ctx: ToolContext, { clave, fila, indice, otra, inicio }: { clave: string | null; fila: Fila | null; indice?: number; otra: boolean; inicio: boolean }): Promise<Reglas | null> {
  const t = plano(sinPunto(texto)).replace(/['’]/g, ""), limpio = sinPunto(texto), sin = (k: string): Datos => { const { [k]: _, ...x } = d; void _; return x; };
  const contacto = (k: string, v: string): Datos => { const fuera = txt(d.sin_contacto).split(",").filter((x) => x && x !== k), x = { ...sinCorregir(d), [k]: v }; if (fuera.length) x.sin_contacto = fuera.join(","); else delete (x as Datos).sin_contacto; return x; };
  if (clave === "correccion") { const v = valorCorrecto(txt(d.corrige), texto); return v ? { datos: contacto(txt(d.corrige), v) } : null; }
  // «No era octubre, fue noviembre»: whatever is being asked. An open row that is not in the list yet goes with the rest.
  const vez = inicio ? null : enVezDe(texto);
  if (vez) {
    const l = filas(d, clave ?? ""), k = fila ? (indice !== undefined && l[indice] ? indice : l.length) : -1, conFila = fila && clave ? { ...d, [clave]: k < l.length ? l.map((y, n) => (n === k ? fila : y)) : [...l, fila] } : d, x = cambiarPor(conFila, vez.era, vez.es);
    if (x) return { datos: x, sigue: fila && clave ? { otra: clave } : "igual" };
  }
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
    const s = txt(d.suelto), x = sin("suelto"), habla = soloIdiomas(limpio); if (habla.length) return { datos: { ...d, idiomas: [...new Set([...lista(d.idiomas), ...habla])].slice(0, 6) } };
    if (/^(?:otro|another|it was another|es otro|un trabajo|a job)\b/.test(t)) return { datos: { ...x, trabajos: [...trabajos, { puesto: s }] } };
    if (/\b(?:hacia|did|hice|ahi|there)\b/.test(t) && ultimo) return { datos: { ...x, trabajos: [...trabajos.slice(0, -1), { ...ultimo, funciones: s }] } };
    return /^(?:no|ningun\w*|neither|nada|omitir|skip|none|olvidelo|forget it)\b/.test(t) ? { datos: x, sigue: { otra: "trabajos" } } : null;
  }
  // «My phone is 8888 5512», «me llamo…» with the summary in view.
  if (clave === null && !inicio) { const x = datosPropios(texto.replace(VACILA, ""), d, "-"); if (x && ["telefono", "nombre", "ubicacion"].some((k) => x[k] !== d[k])) return { datos: x.telefono !== d.telefono ? contacto("telefono", txt(x.telefono)) : x }; }
  // «Sí», and then «no»: there was no other job after all. An empty one is not kept.
  if (clave === "trabajos" && !otra && trabajos.length && !Object.values(fila ?? {}).some((v) => v && v !== "-") && /^(?:no|ningun\w*|nada(?: mas)?|ya no|none|no more|nothing(?: else)?|omitir|skip)$/.test(t)) return { datos: d, omite: ["trabajos"] };
  if (clave === "estudios" && !fila && SIN_ESTUDIOS.test(t)) return { datos: d, omite: ["estudios"] };
  // A name by itself, where they were asked what they can do or with the summary in view: whose résumé it is.
  if ((clave === "habilidades" || clave === "idiomas" || clave === "estudios" && !fila || clave === null && !inicio) && (clave === null || !txt(d.nombre)) && clasificarNombre(limpio) === "nombre") return { datos: { ...d, nombre: sinGritar(limpio) }, aviso: dicho("Es el nombre que llevará el currículum.", "That is the name the resume will carry.") };
  // «No ponga que me despidieron»: an instruction, and nothing to note.
  if (!inicio && /\b(?:no (?:me )?(?:ponga\w*|incluya\w*|mencione\w*|diga\w*)|(?:dont|do not) (?:put|include|mention|say))\b.*\b(?:despid\w*|echaron|fired|let go|laid off)/.test(t)) return { datos: d, aviso: dicho("El currículum no dice por qué salió de un trabajo.", "The resume does not say why you left a job."), sigue: "igual" };
  if (clave === "habilidades" && /^(?:thats (?:everything|all|it)|eso es todo|es todo|nada mas)\b/.test(t)) return { datos: d, omite: ["habilidades"] };
  if (!inicio && SIN_ESE_DATO.test(t)) return { datos: d, aviso: dicho("El currículum no lleva ese dato.", "The resume does not include that."), sigue: "igual" };
  // «I teach yoga, freelance, for about 6 years» where the position was asked: it is a job they have.
  if (clave === "puesto" && !fila && /^(?:yo|i|desde|since|actualmente|ahora|currently|now) /.test(t) && cortarCorrido(limpio).length < 2) { const r = trabajosDichos(limpio).map(sinVerbo); if (r.length === 1 && r[0].lugar && r[0].fechas) return { datos: { ...d, trabajos: [...trabajos, filaDe(r[0])].slice(0, 12) } }; }
  // «Ahí limpio aulas y corto el zacate», after a job: what they do there.
  if (clave === "puesto" && !fila && /^(?:ahi|alli|alla|there) /.test(t) && ultimo) return { datos: vacio(ultimo.funciones) ? conUltimo({ funciones: mayuscula(limpio.replace(/^\S+\s+/, "")) }) : d };
  // «Busco de guía o recepción», asked about something else: the position.
  if (clave !== "puesto" && !inicio && !fila && !/\d/.test(t)) { const b = /^(?:yo\s+)?(?:busco|ando\s+buscando|i['’]?m\s+looking\s+for|looking\s+for)\s+(?:(?:un\s+)?(?:trabajo|puesto|algo|work|a\s+job|something)\s+)?(?:de|como|as)\s+(?:an?\s+)?(\p{L}[^,.;\n]{2,60})/iu.exec(limpio)?.[1]; if (b) return { datos: { ...d, puesto: mayuscula(sinPunto(b)) }, sigue: "igual" }; }
  // «Soy muy buena con los clientes» where a study was being asked: how they are.
  if (clave === "estudios" && !/\d/.test(t) && !ESTUDIO.test(t) && /^(?:(?:yo )?soy|(?:im|i am)) /.test(t)) { const x = limpio.replace(/^(?:yo\s+)?(?:soy|i['’]?m|i\s+am)\s+/i, ""); if (HABILIDAD.test(plano(x))) return { datos: { ...d, habilidades: [...new Set([...lista(d.habilidades), ...listaDicha(x).map(mayuscula)])].slice(0, 10) }, sigue: "igual" }; }
  // «Yo he trabajado cogiendo café toda la vida», «con don Beto en Tarrazú», «desde el 95»: the job, told where the position was asked.
  if (clave === "puesto" && !fila) {
    const m = GERUNDIO.exec(limpio), falta = trabajos.length === 1 && !ultimo!.puesto ? ultimo! : null;
    if (m && !falta && !/\d{4}/.test(periodoEn(limpio).fechas)) return { datos: { ...d, trabajos: [...trabajos, { funciones: mayuscula(una(m[1], 300)) }] }, aviso: dicho("Eso va en lo que ha hecho.", "That goes in what you have done.") };
    const donde = falta && !falta.lugar ? /^(?:con|en|at|with|for|para)\s+(?:(?:el|la|un|una|the|a)\s+)?(\p{L}.{2,80})$/iu.exec(limpio)?.[1] : "", f = falta && !falta.fechas && /^(?:como\s+)?(?:desde|del?|entre|since|from)\s/i.test(limpio) ? periodoEn(limpio) : null;
    if (donde && !/\d/.test(donde)) return { datos: conUltimo({ lugar: mayuscula(donde) }) };
    if (f && /\d{4}/.test(f.fechas) && !/\p{L}{3}/u.test(f.resto)) return { datos: conUltimo({ fechas: f.fechas }) };
  }
  const c = corregido(texto, d); if (c) return { datos: c, sigue: "igual" };
  // «Antes estuve en una constructora», with the studies being asked: a job, never a study.
  if (clave === "estudios" && !fila && HISTORIA.test(limpio) && !ESTUDIO.test(t)) { const r = trabajosDichos(limpio).map(sinVerbo).filter((x) => x.lugar).map((x) => (/(?<!\p{L})(?:pero|but)(?!\p{L})/iu.test(x.funciones) ? { ...x, funciones: "" } : x)); if (r.length) return { datos: { ...d, trabajos: [...filas(d, "trabajos"), ...r.map(filaDe)].slice(0, 12) }, sigue: "igual" }; }
  if (clave !== "estudios" && NIVEL_SOLO_ESTUDIO.test(t)) return { datos: { ...d, estudios: [...filas(d, "estudios"), { estudio: mayuscula(limpio.replace(/^i (?:have|did|finished)\s+/i, "")) }].slice(0, 12) }, sigue: "igual" };
  if (!fila && /^(?:(?:un|una|el|a) )?(?:curso|diplomado) (?:de|en) |^(?:[a-z]+ )?(?:[a-z]+ (?:certificate|course)) (?:19|20)\d\d$/.test(t)) { const e = estudiosDichos(limpio, Number(ctx.today.date.slice(0, 4)), ctx.locale === "en"); if (e.length) return { datos: { ...d, estudios: [...filas(d, "estudios"), ...e.map((f) => ({ lugar: "-", fechas: "-", ...f, leido: "1" }))].slice(0, 12) }, sigue: "igual" }; }
  // At «what did you do there», «hago…» answers that; «tengo…» is still something they have.
  const sabe = inicio ? null : habilidadesDichas(texto), contando = !!fila && fila.funciones === undefined && (fila.puesto !== undefined && fila.lugar !== undefined);
  if (sabe && !(contando && !/^(?:tengo|i have)/.test(sabe.verbo))) return { datos: { ...d, habilidades: [...new Set([...lista(d.habilidades), ...sabe.cosas])].slice(0, 10) }, aviso: dicho("Lo puse en habilidades.", "I put it under skills."), sigue: "igual" };
  const ajeno = clave === "trabajos" ? ajenoAlTrabajo(texto, d, fila, indice, otra, ctx) : null; if (ajeno) return ajeno;
  // «Ahí era ayudante eléctrico» where the position was asked: the position, without the words around it.
  const era = clave === "trabajos" && fila && fila.lugar && !fila.puesto ? /^(?:(?:ah[ií]|all[ií])\s+)?(?:yo\s+)?(?:era|fui|i\s+was(?:\s+an?)?)\s+(?:(?:el|la|un|una)\s+)?(.{3,60})$/iu.exec(limpio)?.[1] : "";
  if (era && pareceCargo(era)) { const k = indice !== undefined && trabajos[indice] ? indice : -1, f = { ...fila!, puesto: mayuscula(era) }; return { datos: { ...d, trabajos: k >= 0 ? trabajos.map((y, n) => (n === k ? f : y)) : [...trabajos, f] }, sigue: { otra: "trabajos" } }; }
  // «Desde el 95» where the position was asked: its years, and the position is asked again.
  if (clave === "trabajos" && fila && fila.lugar && !fila.puesto && !/\d{4}/.test(fila.fechas ?? "") && /^(?:(?:yo |i |im |ive been )?(?:estoy |estuve |sigo |trabaj\w+ |am |was |worked )?(?:(?:ahi|alli|there) )?)?(?:desde|del?|entre|since|from)\s/i.test(t)) { const p = periodoEn(limpio.replace(/^.*?(?=(?:desde|del?|entre|since|from)\s)/iu, "").replace(/\s+(?:y\s+(?:ah[ií]\s+)?sigo|and\s+still\s+there)(?:\s+(?:ah[ií]|there))?$/iu, "")); if (/\d{4}/.test(p.fechas) && !/\p{L}{3}/u.test(p.resto)) { const k = indice !== undefined && trabajos[indice] ? indice : -1, f = { ...fila, fechas: p.fechas }; return { datos: { ...d, trabajos: k >= 0 ? trabajos.map((y, n) => (n === k ? f : y)) : [...trabajos, f] }, sigue: { otra: "trabajos" } }; } }
  // «Excel, inglés básico» where the school of a study was asked: neither is the school.
  if (clave === "estudios" && fila?.estudio && !/\d/.test(t) && !ESTUDIO.test(t)) {
    const cosas = listaDicha(limpio), habla = cosas.flatMap(soloIdiomas), sabe = cosas.filter((x) => !soloIdiomas(x).length);
    if ((habla.length || sabe.some((x) => HABILIDAD.test(plano(x)))) && sabe.every((x) => HABILIDAD.test(plano(x)) || cosas.length > 1 && /^\p{Ll}/u.test(x)) && !(cosas.length === 1 && habla.length && /^\S+$/.test(limpio))) return { datos: { ...d, ...(habla.length ? { idiomas: [...new Set([...lista(d.idiomas), ...habla])].slice(0, 6) } : {}), ...(sabe.length ? { habilidades: [...new Set([...lista(d.habilidades), ...sabe])].slice(0, 10) } : {}) }, sigue: "igual" };
  }
  // «Tel 8888 1212, vivo en Desamparados» while a row is open: both, and the row stays open.
  if (fila && /\b(?:vivo en|vivo por|i live in|living in|soy de)\b/.test(t) && !/\b(?:19|20)\d\d\b/.test(t)) { const r = repartir(limpio, d, ctx, null); if (r.cosas >= 2 && !r.sobra.length && ["trabajos", "estudios", "habilidades"].every((k) => r.datos[k] === d[k])) return { datos: r.datos, sigue: "igual" }; }
  if (fila) return null;
  if (!txt(d.puesto) && clave === "puesto" || inicio && !d.nombre_dudoso) {
    const suyo = sinPresentar(inicio ? sinPunto(texto.replace(/^.*?\b(?:curr[ií]culum|curr[ií]culo|cv|hoja de vida|r[eé]sum[eé])\b[\s:,.]*/i, "").replace(/^(?:de|para|for|of)\s+/i, "")) : limpio), n0 = clasificarNombre(suyo), n = inicio && n0 !== "nombre" ? null : n0;
    if (n === "nombre") return { datos: { ...d, nombre: sinGritar(suyo) }, aviso: dicho("Es el nombre que llevará el currículum.", "That is the name the resume will carry.") };
    if (n === "duda") return { datos: { ...d, nombre_dudoso: suyo }, reabre: "es_nombre" };
  }
  // «Quiero entrar a una agencia de motos»: what they want next was never a job they had.
  if (clave === "trabajos" && !inicio && !fila && /^(?:yo )?(?:quiero|quisiera|me gustaria|deseo|i want to|i would like to|id like to) (?:entrar|trabajar|aplicar|ingresar|conseguir|work|get into|apply|join)\b/.test(t)) {
    const mas = texto.replace(/^[^.;\n]*[.;\n]?\s*/, ""), r = /\p{L}{3}/u.test(mas) ? await reglasDeCv(mas, d, ctx, { clave, fila, indice, otra, inicio }) : null;
    return r ?? { datos: d, aviso: dicho("Aquí van los trabajos que ya ha tenido.", "The jobs you have already had go here."), sigue: "igual" };
  }
  const cuerpo = inicio ? texto.replace(/^.*?\b(?:curr[ií]culum|curr[ií]culo|cv|hoja de vida|r[eé]sum[eé])\b[\s:,.]*/i, "") : texto;
  // A name where a job was asked: whose it is, before it is kept as a position.
  if (clave === "trabajos" && !txt(d.nombre) && clasificarNombre(limpio) === "nombre") return { datos: { ...d, nombre_dudoso: limpio }, reabre: "es_nombre" };
  if (cuerpo.trim().split(/\s+/).length >= 2) {
    const r = repartir(cuerpo, d, ctx, clave), nuevos = r.datos.nombre !== d.nombre || r.datos.telefono !== d.telefono || r.datos.correo !== d.correo;
    if (r.cosas >= 2 || r.cosas === 1 && nuevos && clave !== null && (r.sobra.length === 0 || r.datos.nombre !== d.nombre)) return { datos: r.datos, ...(r.sobra.length ? { aviso: dicho(`Esto no lo agregué porque no supe a qué dato corresponde: "${r.sobra.join(", ")}". Puede decírmelo de otra forma.`, `I did not add this because I could not tell what it is: "${r.sobra.join(", ")}". You can say it another way.`) } : {}) };
  }
  if (clave === "trabajos" && otra && ultimo && !/^(?:si|no|yes|ya|ok|okay|great|perfect|fine|eso es todo|es todo|nada mas|solo eso|thats (?:all|it)|that is all|listo|omitir|skip|done|continue|sigamos)\b/.test(t)) {
    const p = periodoEn(texto);
    if (/\d{4}/.test(p.fechas) && !/\p{L}{3}/u.test(p.resto)) return { datos: conUltimo({ fechas: p.fechas }), sigue: "igual" };
    // «Estoy ahí desde el 2020 y sigo».
    if (/\d{4}/.test(p.fechas) && t.split(" ").length <= 10 && /^(?:(?:yo|i|im|i m) )?(?:estoy|estuve|sigo|trabaj\w+|am|was|still|have been|ive been|worked)\b.*\b(?:ahi|alli|there)\b/.test(t)) return { datos: conUltimo({ fechas: p.fechas }), sigue: "igual" };
    const r = trabajosDichos(texto), solo = !p.fechas && !r.some((x) => x.lugar);
    if (solo && HACIA.test(t) && vacio(ultimo.funciones)) return { datos: conUltimo({ funciones: mayuscula(limpio) }), sigue: "igual" };
    const cosas = listaDicha(texto).map((y) => mayuscula(y)); if (solo && cosas.length && !ENREDADO.test(t) && !cosas.some((y) => pareceCargo(y) || IDIOMA.test(plano(y))) && !ESTUDIO.test(t) && (cosas.every((y) => QUE_HACE.test(plano(y))) || cosas.length > 1 && cosas.every((y) => y.split(" ").length <= 4) && !vacio(ultimo.funciones))) return { datos: { ...d, habilidades: [...new Set([...lista(d.habilidades), ...cosas])].slice(0, 10) }, sigue: "igual" };
    if (solo && t.split(" ").length <= 8 && !pareceCargo(limpio) && (vacio(ultimo.funciones) || !/\s/.test(t)) && !IDIOMA.test(t) && !ESTUDIO.test(t) && !SABE.test(t) && !/^(?:eso es todo|nada mas|thats all|despues|luego|later|ill|i will)\b/.test(t)) return { datos: { ...d, suelto: mayuscula(limpio) }, reabre: "suelto_es" };
  }
  // «First aid, cooking» where a course is asked: what they can do, which claims less than a study.
  if (clave === "estudios" && otra) { const x = listaDicha(texto).map((y) => mayuscula(y.replace(/^(?:yo\s+)?(?:s[eé]|manejo|domino|i\s+know(?:\s+how\s+to)?|i\s+can)\s+(?=\p{L})/iu, ""))); if ((x.length > 1 || HABILIDAD.test(t)) && !ESTUDIO.test(t) && !/\d/.test(t) && !x.some((y) => IDIOMA.test(plano(y))) && !/^(?:si|no|yes)\b/.test(t)) return { datos: { ...d, habilidades: [...new Set([...lista(d.habilidades), ...x])].slice(0, 10) }, aviso: dicho("Lo puse en habilidades. Si son cursos, dígame dónde los llevó.", "I put it under skills. If they are courses, tell me where you took them."), sigue: "igual" }; }
  // «Fluent», after the languages: their level, not a skill.
  if (NIVEL_SOLO.test(t) && lista(d.idiomas).length && clave !== "nivel") { const l = lista(d.idiomas), n = limpio.toLowerCase(); return { datos: { ...d, idiomas: l.map((x) => (/\s/.test(x.trim()) ? x : `${x} (${n})`)) }, sigue: "igual" }; }
  return null;
}
