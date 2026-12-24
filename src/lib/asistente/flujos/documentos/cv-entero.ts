import type { Datos, Entero, Fila } from "@/lib/asistente/flujos/tipos";
import type { ToolContext } from "@/lib/asistente/types";
import { sinRespaldo, soloNegado, sostener, valeEnResumen } from "./afirmaciones";
import { CORREO, mayuscula, plano, sinPunto, txt, una } from "./_comun";
import { filaLeida, mezclarEstudios, periodoDicho } from "./estudios";
import { institucionesDe } from "./instituciones";
import { COMUN, SEPARA, cadena, cadenas, cifrasDe, conMensaje, esOtra, leerTodo, mensajesDe } from "./entero";
import { IDIOMA_DICHO, cualidad, enSusPalabras, idiomaConNivel, trabajosLeidos } from "./lector";

/**
 * THE RÉSUMÉ, READ FROM THE WHOLE CONVERSATION (23-Dec-2026): the same as the letter and the quote (entero.ts). The model returns the
 * résumé with everything the person wrote; the code keeps what they said, and asks once for what is missing.
 */
const SISTEMA = `Usted hace el currículum de una persona de Costa Rica. Recibe todo lo que la persona escribió en el chat, en orden. ${COMUN}
Devuelva SOLO este JSON: {"accion":"","puesto":"","da_igual_el_puesto":false,"trabajos":[{"puesto":"","lugar":"","fechas":"","funciones":""}],"estudios":[""],"habilidades":[""],"idiomas":[""],"nombre":"","ubicacion":"","telefono":"","correo":"","resumen":""}
Use las palabras de la persona, con buena ortografía y mayúscula solo en la primera palabra y los nombres, en el idioma en que escribe.
- "puesto": el puesto que busca o su oficio, como nombre de puesto ("Dependiente de tienda", "Niñera"). Si dice un área ("algo de oficina"), "Asistente de oficina". "da_igual_el_puesto" true si dice que cualquiera o lo que sea.
- "trabajos": uno por lugar, el más reciente primero. "puesto": el nombre del puesto ("Mesera", "Cuidadora de adulto mayor", "Chofer de vagoneta"), nunca las tareas ni "por cuenta propia"; "" si no se sabe. "lugar": la empresa o clase de lugar ("una soda"); "Por cuenta propia" si trabaja por su cuenta. "fechas": "2019 a 2022", "desde 2023" o "2 años", solo si las dijo de ESE trabajo; "el año pasado" se escribe con el año en cifras y "hasta ahorita" es "a la actualidad"; si pide no poner las fechas de un trabajo, ""; los años de experiencia en total no son las fechas de un trabajo. "funciones": todo lo que hacía ahí, separado por comas. Cuidar a un familiar y los trabajos informales también son trabajos. El puesto que busca no es un trabajo que tuvo.
- "estudios": "Título, lugar, años", solo con las partes que dijo: si solo dijo dónde, solo el lugar ("ULACIT"). El lugar va como lo escribió, sin completar siglas. "2015 a 2019"; si todavía estudia, "desde 2022" o "a la actualidad". Una respuesta corta sobre un estudio completa ese estudio. Ponga también lo que no terminó ("Colegio sin terminar", "Noveno año") y los cursos.
- "habilidades": lo que sabe hacer, licencias, disponibilidad y cualidades que dijo, de una a cinco palabras cada una; si está en un colegio profesional, "Miembro del Colegio de...".
- "idiomas": con el nivel si lo dijo.
- "nombre", "ubicacion" (donde vive), "telefono", "correo": de la persona, solo si los escribió. Nunca ponga el número de cédula, aunque lo escriba.
- "resumen": dos oraciones naturales en primera persona ("Trabajé", "Tengo") solo con esos hechos y esas palabras. Lo que hace ahora va en presente. Ninguna cualidad ni experiencia que no dijo. "" si todavía no contó nada.`;

const CEDULA = /\b(?:cedula|dimex|dni|pasaporte|passport|id (?:number|card)|numero de identificacion)\b|(?<!\d)\d[ -]?\d{4}[ -]?\d{4}(?!\d)|(?<!\d)\d{11,12}(?!\d)/;
const BUSCA = /\b(?:busc\w*|quiero|quisiera|gustaria|aplic\w*|postul\w*|puesto|curriculum (?:de|para)|cv (?:de|para)|soy|looking|want|apply\w*|position|job as|work as|i am|im|resume (?:for|as))\b/;
const EN_TOTAL = /\b(?:de experiencia|en total|en el oficio|of experience|in total|altogether|de edad|years old)\b/;
const significa = (t: string) => (plano(t).match(/[a-z]{4,}/g) ?? []).map((w) => w.slice(0, 5));
/** The dates go with the job they were said of: in the message that tells it, or in the next answers before another job. */
function fechasDeEse(f: Fila, filas: Fila[], trozos: string[]): boolean {
  const n = [...cifrasDe(f.fechas ?? "")]; if (!n.length) return true;
  const con = trozos.flatMap((t, i) => (n.every((x) => cifrasDe(t).has(x) || cifrasDe(t).has(x % 100)) ? [i] : []));
  // «Tengo 8 años de experiencia» is not how long one job lasted.
  if (con.length && con.every((i) => mensajesDe(trozos[i]).join(" ").split(/[.;\n]/).filter((c) => n.some((x) => cifrasDe(c).has(x))).every((c) => EN_TOTAL.test(plano(c)) && !/(?:19|20)\d\d/.test(c)))) return false;
  if (filas.length < 2 || !con.length) return true;
  const suyas = (x: Fila) => new Set(significa(`${x.lugar ?? ""} ${x.puesto ?? ""}`)), habla = (x: Fila, t: string) => { const w = suyas(x); return significa(t).some((y) => w.has(y)); };
  return con.some((i) => { for (let k = i; k >= Math.max(0, i - 3); k--) { if (habla(f, trozos[k])) return true; if (filas.some((x) => x !== f && habla(x, trozos[k]))) return false; } return true; });
}
/** «No lo ponga», «perdón, es…»: only then something noted may go away between one reading and the next. */
const QUITA = /\b(?:quit\w*|borr\w*|elimin\w*|saquel\w*|no (?:lo |la |los |las )?(?:pong\w*|inclu\w*|agreg\w*|menc\w*)|mejor|error|equivoqu\w*|corrij\w*|cambi\w*|perdon|en realidad|solo|sin|remove|delete|actually|wrong|instead|sorry|only|change|don ?t (?:put|include|add|mention)|leave out|not)\b/;
/** What was noted stays, unless the new list already says it in another way. */
const conLoDeAntes = (antes: string[], ahora: string[]) => [...ahora, ...antes.filter((x) => !ahora.some((y) => enSusPalabras(x, y, 0.6) || enSusPalabras(y, x, 0.6)))];
export async function cvEntero(texto: string, donde: { datos: Datos; pregunta: string }, ctx: ToolContext, o: { hechos: (d: Datos) => string; simple: (d: Datos) => string; marca: (d: Datos) => string }): Promise<Entero | null> {
  const d = donde.datos, en = ctx.locale === "en", charla = conMensaje(txt(d.charla), texto, donde.pregunta), trozos = charla.split(SEPARA).filter(Boolean), mensajes = mensajesDe(charla), hoy = Number(ctx.today.date.slice(0, 4)), p0 = plano(mensajes.join("\n"));
  const dichos = `${mensajes.join("\n")}${/\b(?:este ano|this year)\b/.test(p0) ? ` ${hoy}` : ""}${/\b(?:ano pasado|last year)\b/.test(p0) ? ` ${hoy - 1}` : ""}`;
  const t0 = Date.now(), r = await leerTodo(SISTEMA, `${en ? "Write everything in ENGLISH. Do not guess the gender: \"Server\", not \"Waitress\"." : "Escriba en español."} Este año es ${hoy}.\n\nLO QUE ESCRIBIÓ LA PERSONA:${charla}`, ctx, 1500);
  // «ulacit» comes back as its official name: that is not invented.
  const conNombres = `${dichos}\n${institucionesDe(dichos)}`;
  const base: Datos = { ...d, charla };
  if (!r) return { datos: { ...base, sin_leer: "1" }, sinLeer: true };
  delete base.sin_leer;
  if (r.accion === "cancelar") return { datos: base, cancelar: true };
  if (esOtra(r, texto)) return { datos: base, otra: true };
  const nuevo: Datos = { ...base };
  const limpio = (x: string) => !CEDULA.test(plano(x));
  // «De 2021 hasta ahorita».
  for (const x of Array.isArray(r.trabajos) ? r.trabajos : []) if (x && typeof x === "object" && typeof (x as Fila).fechas === "string") (x as Fila).fechas = (x as Fila).fechas.replace(/^((?:19|20)\d\d)\s*(?:-|–|a|al|to|hasta)?\s*(?:la |el |hasta )?(?:ahorita|ahora|hoy|la fecha|fecha|now|today|current)$/i, "$1 a la actualidad");
  const leidos = trabajosLeidos((Array.isArray(r.trabajos) ? r.trabajos : []).filter((x) => x && typeof x === "object" && ["puesto", "lugar", "funciones"].some((k) => cadena((x as Fila)[k], 900))), [], dichos, dichos, true, en, dichos);
  const filas = (typeof leidos === "string" ? [] : leidos).map((f) => Object.fromEntries(Object.entries(f).filter(([, v]) => v && v !== "-" && limpio(v))) as Fila).filter((f) => f.puesto || f.lugar || f.funciones);
  for (const f of filas) if (f.puesto && (plano(f.puesto) === plano(f.lugar ?? "") || /^(?:por cuenta propia|self-employed|freelance)$/i.test(f.puesto))) { f.lugar ||= f.puesto; delete f.puesto; }
  const quita = QUITA.test(plano(d.sin_leer ? mensajes.slice(-2).join(" ") : texto).replace(/['’]/g, " ")), deAntes = ((Array.isArray(d.trabajos) ? d.trabajos : []) as Fila[]).map((f) => Object.fromEntries(Object.entries(f).filter(([, v]) => v && v !== "-")) as Fila);
  // What was noted of a job, or closed because they do not remember it, does not go away because this reading left it out.
  const previos = (Array.isArray(d.trabajos) ? d.trabajos : []) as Fila[], libres = [...previos];
  for (const f of filas) {
    let k = libres.findIndex((a) => a.lugar && a.lugar !== "-" && f.lugar && enSusPalabras(a.lugar, f.lugar, 0.5)); if (k < 0) k = libres.findIndex((a) => a.puesto && f.puesto && plano(a.puesto) === plano(f.puesto) && !(a.lugar && f.lugar && a.lugar !== "-")); if (k < 0 && filas.length === previos.length && libres.length === 1) k = 0;
    if (k >= 0) { const [a] = libres.splice(k, 1); for (const p of ["puesto", "lugar", "fechas", "funciones"]) if (a[p] && !f[p] && !(quita && a[p] !== "-")) f[p] = a[p]; }
  }
  if (!quita && filas.length < deAntes.length) for (const a of deAntes) if (a.lugar && !filas.some((f) => enSusPalabras(a.lugar, `${f.lugar ?? ""} ${f.puesto ?? ""}`, 0.5))) filas.push(a);
  for (const f of filas) if (f.fechas && f.fechas !== "-" && !fechasDeEse(f, filas, trozos) && !previos.some((a) => a.fechas === f.fechas)) delete f.fechas;
  const puesto = sinPunto(cadena(r.puesto, 120));
  if (puesto && enSusPalabras(puesto, dichos, 0.5)) nuevo.puesto = mayuscula(puesto);
  else if (r.da_igual_el_puesto === true && /\b(?:cualquier\w*|igual|sea|salga|haya|any\w*|whatever)\b/.test(p0)) nuevo.puesto = en ? "Open to different positions" : "Disponible para distintos puestos";
  // Never said what they are looking for: the trade of the most recent job, not of an old one.
  if (filas[0]?.puesto && filas[0].puesto !== "-" && (!nuevo.puesto || !BUSCA.test(p0) && filas.some((f) => plano(f.puesto ?? "") === plano(txt(nuevo.puesto))))) nuevo.puesto = filas[0].puesto;
  // «Es B2, no B1».
  const negadas = [...plano(texto).matchAll(/\b(?:no|not) (?:es |era |a |an |the |la |el )?([a-z0-9]{2,})/g)].map((m) => m[1]);
  const anotados = (k: string) => (quita || !Array.isArray(d[k]) ? [] : (d[k] as (string | Fila)[]).map((x) => (typeof x === "string" ? x : x.estudio ?? "")).filter((x) => x && x !== "-" && !negadas.some((w) => plano(x).split(/[^a-z0-9]+/).includes(w))));
  const poner = (k: string, v: unknown[]) => { if (v.length) nuevo[k] = v as Datos[string]; else if (Array.isArray(r[k])) delete nuevo[k]; };
  poner("trabajos", filas);
  const fuente = dichos.replace(/['’]/g, " "), anios = (x: string) => [...cifrasDe(x)].every((n) => cifrasDe(fuente).has(n) || n === 1);
  const leidas = [...new Map((Array.isArray(r.estudios) ? r.estudios : []).slice(0, 12).flatMap((x): [string, Fila][] => { const f = filaLeida(x, hoy, en); return f ? [[JSON.stringify(f), f]] : []; })).values()].flatMap((f): Fila[] => {
    // Each part has to be theirs; the one that is not is asked.
    const g: Fila = { ...f }, suyo = (v: string, parte: number) => limpio(v) && anios(v) && enSusPalabras(v.replace(/\bsin terminar\b|\bincomplet[oa]\b|\bunfinished\b|\bcurso\b/gi, " "), conNombres, parte);
    if (g.estudio && !suyo(g.estudio, 0.6)) delete g.estudio;
    if (g.lugar && !suyo(g.lugar, 0.6)) delete g.lugar;
    if (g.fechas && !anios(g.fechas.replace(/^\d{2}\/|(?<= )\d{2}\//g, "")) && !/\bhace\b|\bago\b/.test(p0)) delete g.fechas;
    return g.estudio || g.lugar || g.cuales ? [g] : [];
  });
  const ultimo = `${texto}\n${institucionesDe(texto)}`, notados = ((Array.isArray(d.estudios) ? d.estudios : []) as Fila[]).filter((f) => !negadas.some((w) => plano(f.lugar ?? "").split(/[^a-z0-9]+/).includes(w)) || !quita);
  const dice = (v: string, parte: string) => (parte === "fechas" ? periodoDicho(texto, hoy, true).fechas === v || /\d{4}/.test(v) && [...cifrasDe(v)].every((n) => cifrasDe(texto).has(n) || cifrasDe(texto).has(n % 100)) : enSusPalabras(v, ultimo, 0.6));
  poner("estudios", mezclarEstudios(notados, leidas, dice, quita && leidas.length > 0));
  poner("habilidades", conLoDeAntes(anotados("habilidades"), [...new Set(cadenas(r.habilidades, 14, 80).map(sinPunto).filter((x) => limpio(x) && !IDIOMA_DICHO.test(plano(x)) && enSusPalabras(x, dichos, 0.6) && !soloNegado(x, dichos) && !sinRespaldo(x.replace(/^(?:manejo|uso|disponibilidad|miembro|member) (?:del?|para|of(?: the)?) /i, ""), dichos).length).map(cualidad))]).filter((x) => plano(x) !== plano(txt(nuevo.puesto)) && !((nuevo.estudios ?? []) as Fila[]).some((e) => plano(e.estudio ?? "") === plano(x))).slice(0, 10));
  poner("idiomas", conLoDeAntes(anotados("idiomas"), [...new Set(cadenas(r.idiomas, 6, 80).filter((x) => { const m = IDIOMA_DICHO.exec(plano(x)); return !!m && enSusPalabras(x, dichos, 0.5) && !soloNegado(m[0], dichos); }).flatMap(idiomaConNivel).map((x) => (/\s|\(/.test(x) ? x : ((Array.isArray(d.idiomas) ? d.idiomas : []) as string[]).find((y) => plano(y).startsWith(`${plano(x)} `)) ?? x)))]));
  for (const k of ["nombre", "ubicacion"] as const) { const v = sinPunto(cadena(r[k], 80)); if (v && enSusPalabras(v, dichos, 1)) nuevo[k] = mayuscula(v); }
  const fono = cadena(r.telefono, 20).replace(/\D/g, "").replace(/^506(?=\d{8}$)/, ""); if (/^[2-8]\d{7}$/.test(fono) && mensajes.some((m) => m.replace(/(?<=\d)[ -](?=\d)/g, "").match(/(?<!\d)(?:506)?\d{8}(?!\d)/g)?.some((x) => x.endsWith(fono)))) nuevo.telefono = fono;
  const correo = CORREO.exec(cadena(r.correo, 120))?.[0]?.toLowerCase(); if (correo && dichos.toLowerCase().includes(correo)) nuevo.correo = correo;
  // «Quíteme el correo», «no tengo teléfono»: not even the one of the account.
  const fuera = new Set(txt(d.sin_contacto).split(",").filter(Boolean)), t = plano(texto);
  for (const [k, re] of [["correo", /\b(?:no|sin|quit\w*|borr\w*|don ?t|without|remove|not)\b[^.;,]{0,40}\b(?:correo|e-?mail|mail)\b/], ["telefono", /\b(?:no|sin|quit\w*|borr\w*|don ?t|without|remove|not)\b[^.;,]{0,40}\b(?:telefono|celular|cel|numero|phone)\b/]] as const) {
    if (re.test(t.replace(/['’]/g, "")) && !(k === "correo" ? CORREO.test(texto) : /\d{4}[ -]?\d{4}/.test(texto))) fuera.add(k); else if (k === "correo" ? CORREO.test(texto) : /\d{4}[ -]?\d{4}/.test(texto)) fuera.delete(k);
    if (fuera.has(k)) delete nuevo[k];
  }
  if (fuera.size) nuevo.sin_contacto = [...fuera].join(","); else delete nuevo.sin_contacto;
  // The summary comes with the reading: the same facts and position need no second call (`preparar`).
  const hechos = o.hechos(nuevo), [propio] = filas.length && cadena(r.resumen, 600) ? await sostener([cadena(r.resumen, 600)], (x) => limpio(x) && valeEnResumen(x, hechos, dichos), hechos, { ...ctx, ia: undefined }) : [""];
  const antes = txt(d.resumen), sirve = propio && propio.length >= 40 ? propio : antes.length >= 40 && antes.split(/(?<=[.!?])\s+/).every((x) => valeEnResumen(x, hechos, dichos)) ? antes : "";
  delete nuevo.resumen; delete nuevo.base;
  // After a slow reading, the plain one: nobody waits twice.
  const queda = sirve || (Date.now() - t0 > 5000 ? o.simple(nuevo) : "");
  if (queda) { nuevo.resumen = una(queda, 600); nuevo.base = o.marca(nuevo); }
  return { datos: nuevo };
}
