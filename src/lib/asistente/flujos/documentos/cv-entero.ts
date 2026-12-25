import type { Datos, Entero, Fila } from "@/lib/asistente/flujos/tipos";
import type { ToolContext } from "@/lib/asistente/types";
import { sinRepetir, sinRespaldo, soloNegado, sostener, valeEnResumen } from "./afirmaciones";
import { CORREO, mayuscula, plano, sinPunto, txt, una } from "./_comun";
import { filaLeida, mezclarEstudios, periodoDicho } from "./estudios";
import { cortarCorrido } from "./corrido";
import { juntarFechas, olvidos } from "./fechas";
import { periodoEn } from "./historia";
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
- "trabajos": uno por lugar, el más reciente primero. "puesto": el nombre del puesto ("Mesera", "Cuidadora de adulto mayor", "Chofer de vagoneta"), nunca las tareas ni "por cuenta propia"; "" si no se sabe. "lugar": la empresa o clase de lugar ("una soda"); "Por cuenta propia" si trabaja por su cuenta. "fechas": "2019 a 2022", "desde 2023" o "2 años", solo si las dijo de ESE trabajo; "el año pasado" se escribe con el año en cifras y "hasta ahorita" es "a la actualidad"; "hace 3 años" de algo que sigue haciendo es "desde" ese año; "salí en 2022" o "me fui en 2022", sin decir cuándo entró, es "hasta 2022"; si pide no poner las fechas de un trabajo, ""; los años de experiencia en total no son las fechas de un trabajo. "funciones": todo lo que hacía ahí, separado por comas. Si dijo los meses o que era por temporadas, va en "fechas" ("octubre 2019 a enero 2022"). Un curso, una licencia o una certificación no es un trabajo. Cuidar a un familiar y los trabajos informales también son trabajos: diga a quién cuida ("Cuido a mi abuela, le doy los medicamentos"). El puesto que busca no es un trabajo que tuvo.
- "estudios": "Título, lugar, años", solo con las partes que dijo: si solo dijo dónde, solo el lugar ("ULACIT"). El lugar va como lo escribió, sin completar siglas. "2015 a 2019"; si todavía estudia, "desde 2022" o "a la actualidad". Una respuesta corta sobre un estudio completa ese estudio. Ponga también lo que no terminó ("Colegio sin terminar", "Noveno año") y los cursos.
- "habilidades": lo que sabe hacer, licencias, disponibilidad y cualidades que dijo, de una a cinco palabras cada una; si está en un colegio profesional, "Miembro del Colegio de...".
- "idiomas": con el nivel si lo dijo. El que dice que no habla, no va. Una licencia o un permiso vencido va con "(vencido)".
- "nombre", "ubicacion" (donde vive, solo si dijo que vive ahí o es de ahí; el lugar de un trabajo no lo es), "telefono", "correo": de la persona, solo si los escribió. Nunca ponga el número de cédula, aunque lo escriba.
- "resumen": dos oraciones naturales en primera persona ("Trabajé", "Tengo") solo con esos hechos y esas palabras. Lo que hace ahora va en presente. Hable primero del trabajo más reciente. Ninguna cualidad ni experiencia que no dijo. "" si todavía no contó nada.`;

/** The résumé as it stood: the model changes it instead of writing it again from nothing. */
export function comoQuedo(d: Datos): string {
  const filas = (k: string) => ((Array.isArray(d[k]) ? d[k] : []) as (Fila | string)[]).map((x) => (typeof x === "string" ? x : Object.fromEntries(Object.entries(x).filter(([p, v]) => v && v !== "-" && ["puesto", "lugar", "fechas", "funciones", "estudio"].includes(p)))));
  const estudios = (filas("estudios") as (Record<string, string> | string)[]).map((x) => (typeof x === "string" ? x : [x.estudio, x.lugar, x.fechas].filter(Boolean).join(", "))).filter(Boolean);
  const o = { puesto: txt(d.puesto), trabajos: filas("trabajos"), estudios, habilidades: filas("habilidades"), idiomas: filas("idiomas"), nombre: txt(d.nombre), ubicacion: txt(d.ubicacion) };
  return o.trabajos.length || estudios.length || o.habilidades.length ? JSON.stringify(Object.fromEntries(Object.entries(o).filter(([, v]) => v.length))) : "";
}
const CEDULA = /\b(?:cedula|dimex|dni|pasaporte|passport|id (?:number|card)|numero de identificacion)\b|(?<!\d)\d[ -]?\d{4}[ -]?\d{4}(?!\d)|(?<!\d)\d{11,12}(?!\d)/;
const BUSCA = /\b(?:busc\w*|quiero|quisiera|gustaria|aplic\w*|postul\w*|puesto|curriculum (?:de|para)|cv (?:de|para)|soy|looking|want|apply\w*|position|job as|work as|i am|im|resume (?:for|as))\b/;
const EN_TOTAL = /\b(?:de experiencia|en total|en el oficio|of experience|in total|altogether|de edad|years old)\b/;
const significa = (t: string) => (plano(t).match(/[a-z]{4,}/g) ?? []).map((w) => w.slice(0, 5));
/** The dates go with the job they were said of: in the message that tells it, or in the next answers before another job. */
function fechasDeEse(f: Fila, filas: Fila[], trozos: string[]): boolean {
  const n = [...cifrasDe(f.fechas ?? "")]; if (!n.length) return true;
  const mios = trozos.map((t) => mensajesDe(t).join(" "));
  // «No, eran 3 temporadas, 2021 to 2024»: a correction of years already noted for it.
  const con = trozos.flatMap((t, i) => (n.every((x) => cifrasDe(t).has(x) || cifrasDe(t).has(x % 100)) ? [i] : []));
  // «Tengo 8 años de experiencia» is not how long one job lasted.
  if (con.length && con.every((i) => mensajesDe(trozos[i]).join(" ").split(/[.;\n]/).filter((c) => n.some((x) => cifrasDe(c).has(x))).every((c) => EN_TOTAL.test(plano(c)) && !/(?:19|20)\d\d/.test(c)))) return false;
  if (filas.length < 2 || !con.length) return true;
  const suyas = (x: Fila) => new Set(significa(`${x.lugar ?? ""} ${x.puesto ?? ""}${/self-employed|cuenta propia/i.test(x.lugar ?? "") ? " freelance independiente propia propio self-employed own" : ""}`)), habla = (x: Fila, t: string) => { const w = suyas(x); return significa(t).some((y) => w.has(y)); };
  return con.some((i) => { for (let k = i; k >= Math.max(0, i - 3); k--) { const t = k === i ? trozos[k] : mios[k]; if (habla(f, t)) return true; if (filas.some((x) => x !== f && habla(x, t))) return false; } return true; });
}
/** «Me fui en 2022» read as «2022» or «desde 2022»: with nobody saying they started that year, it is when they left. */
function alSalir(fechas: string, mensajes: string[]): string {
  const m = /^((?:\d\d\/)?(\d{4}))(?: – Present)?$/.exec(fechas); if (!m) return fechas;
  // In a dictation with no punctuation the other jobs are in the same sentence: only what is said around that year counts.
  const dichas = mensajes.flatMap((x) => x.split(/[.;,\n]+/)).flatMap(cortarCorrido).filter((c) => c.includes(m[2])).map((c) => periodoEn(c).fechas);
  const sale = (f: string) => /^(?:hasta|until) /.test(f) && f.includes(m[2]);
  const fin = dichas.find(sale); return fin && dichas.every(sale) ? fin : fechas;
}
/** The dates somebody said they do not remember are closed: of the job or the study named last before saying it, or of the only one without them. */
function cerrarOlvidadas(filas: Fila[], estudios: Fila[], trozos: string[]): void {
  const todas = [...filas, ...estudios], corta = (x: string) => (plano(x).match(/[a-z0-9]{3,}/g) ?? []).filter((w) => !/^(?:con|por|the|una|uno|los|las|del|que|and|for|san|santa|mas|para|como|casa)$/.test(w)).map((w) => w.slice(0, 5));
  let antes = "";
  for (const trozo of trozos) {
    const { t, fines } = olvidos(trozo);
    for (const fin of fines) {
      const pal = [...`${antes} ${t.slice(0, fin)}`.matchAll(/[a-z0-9]{3,}/g)], ultima = (f: Fila) => { const w = corta(`${f.puesto ?? ""} ${f.lugar ?? ""} ${f.estudio ?? ""}`); return pal.findLastIndex((p) => w.includes(p[0].slice(0, 5))); };
      const [cerca] = todas.map((f) => ({ f, k: ultima(f) })).filter((x) => x.k >= 0).sort((a, b) => b.k - a.k), sin = todas.filter((f) => !f.fechas);
      const suya = cerca && !cerca.f.fechas ? cerca.f : sin.length === 1 ? sin[0] : null;
      if (suya) suya.fechas = "-";
    }
    antes = `${antes} ${t}`;
  }
}
/** «Vivo en Nosara», «soy de Limón», or the place on its own next to the name and the phone; «surf instructor in Nosara» is where the job is. */
const VIVE = /\b(?:viv[oe]|vivimos|resido|residente|residencia|domicilio|direccion|ubicad[oa]|soy (?:de|vecin[oa])|vecin[oa] de|live|living|reside|based|located|address|i ?m from|i am from|born)\b/;
export function dondeVive(v: string, mensajes: string[], filas: Fila[]): boolean {
  const con = mensajes.flatMap((m) => m.split(/[.;\n]+/)).filter((c) => enSusPalabras(v, c, 1)); if (!con.length || con.some((c) => VIVE.test(plano(c).replace(/['’]/g, " ")))) return con.length > 0;
  return con.some((c) => !c.split(/[,]/).some((x) => enSusPalabras(v, x, 1) && (/\b(?:trabaj\w*|work\w*|instructor\w*|job|empleo|negocio|cliente\w*)\b/.test(plano(x)) || significa(x).filter((w) => !significa(v).includes(w)).length > 0 || filas.some((f) => enSusPalabras(v, `${f.lugar ?? ""} ${f.funciones ?? ""}`, 1)))));
}
/** «9 años de experiencia en total», as they said it. What a job asks for is not theirs. */
export function experienciaDicha(mensajes: string[]): string {
  const m = mensajes.flatMap((x) => x.split(/[.;\n]+/)).filter((c) => !/\b(?:mi|my) (?:jef[ea]|herman\w*|espos\w*|marido|mama|papa|madre|padre|hij[oa]|prim[oa]|ti[oa]|amig\w*|boss|brother|sister|wife|husband|mom|dad|son|daughter|friend) (?:\w+ )?(?:tiene|has)\b/.test(plano(c)) && !/\b(?:pid\w*|piden|exig\w*|requier\w*|no (?:tengo|llego)|menos de|require\w*|asks?|they (?:want|need)|don ?t have|less than)\b/.test(plano(c).replace(/['’]/g, ""))).flatMap((c) => [...c.matchAll(/(?<![\p{L}\d])((?:\d{1,2}|dos|tres|cuatro|cinco|seis|siete|ocho|nueve|diez|once|doce|quince|veinte|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve|fifteen|twenty)\s+(?:a[ñn]os|years))\s+(?:de|of)\s+(?:experiencia|experience)/giu)]).at(-1);
  return m ? m[1].toLowerCase().replace(/anos/, "años").replace(/\s+/g, " ") : "";
}
/** The summary says it even when the writing left it out. */
export function conExperiencia(resumen: string, mensajes: string[], en: boolean): string {
  const total = experienciaDicha(mensajes); if (!resumen || !total || plano(resumen).includes(plano(total))) return una(resumen, 600);
  return una(`${en ? `I have ${total} of experience.` : `Tengo ${total} de experiencia.`} ${resumen}`, 600);
}
const GRADO = /(?<!\p{L})(?:primer|segundo|tercer|cuarto|quinto|first|second|third|fourth|fifth)\s+(?:a[ñn]o|year)(?!\p{L})/iu;
/** «Me llamo Ana, el cel es 8888 1111» is not something they know how to do. */
export const esDatoPersonal = (x: string): boolean => /^(?:y |and )?(?:me llamo|mi nombre|soy de|vivo|resido|naci|(?:el |mi |my )?(?:cel\w*|tel\w*|numero|correo|e ?mail|phone|number|name)|i live|i am from|i m from)\b/.test(plano(x).replace(/['’]/g, " ")) || CORREO.test(x) || /\d{4}[ -]?\d{4}/.test(x);
/** The years that «hace 3 años» or «3 years ago» name. */
const haceAnios = (t: string, hoy: number) => [...plano(t).matchAll(/\b(?:desde )?hace (?:como |unos |mas de )?(\w+) anos?\b|\b(\w+) years? ago\b/g)].flatMap((m) => [...cifrasDe(m[1] ?? m[2])].filter((n) => n > 0 && n < 60).map((n) => hoy - n));
/** «No lo ponga», «perdón, es…»: only then something noted may go away between one reading and the next. */
/** «Ese carné se me venció, no lo ponga»: what they asked to leave out is never printed, not even as what they did. */
const NO_PONER = /\bno (?:lo |la |los |las )?(?:pong\w*|inclu\w*|agreg\w*|menc\w*)|\b(?:leave (?:it|that|them) out|(?:dont|don t|do not) (?:put|include|add|mention))\b/;
const sinLoVetado = (x: string) => x.split(/(?<=\.)\s+|\n/).filter((p) => !NO_PONER.test(plano(p).replace(/['’]/g, ""))).join(" ").trim();
const QUITA = /\b(?:quit\w*|borr\w*|elimin\w*|saquel\w*|no (?:lo |la |los |las )?(?:pong\w*|inclu\w*|agreg\w*|menc\w*)|mejor|error|equivoqu\w*|corrij\w*|cambi\w*|perdon|en realidad|solo|sin|tach\w*|remove|delete|drop|scratch|forget|take (?:\w+ ){0,4}(?:off|out)|actually|wrong|instead|sorry|only|change|don ?t (?:put|include|add|mention)|leave out|not)\b/;
/** What was noted stays, unless the new list already says it in another way. */
const conLoDeAntes = (antes: string[], ahora: string[]) => [...ahora, ...antes.filter((x) => !ahora.some((y) => enSusPalabras(x, y, 0.6) || enSusPalabras(y, x, 0.6)))];
const SIGUE_AHI = /\b(?:desde|sigo|todavia|aun|actualmente|ahora|ahorita|hasta (?:hoy|la fecha)|hace|tengo|since|still|now|currently|to date)\b/;
export async function cvEntero(texto: string, donde: { datos: Datos; pregunta: string }, ctx: ToolContext, o: { hechos: (d: Datos) => string; simple: (d: Datos) => string; marca: (d: Datos) => string }): Promise<Entero | null> {
  const d = donde.datos, en = ctx.locale === "en", charla = conMensaje(txt(d.charla), texto, donde.pregunta), trozos = charla.split(SEPARA).filter(Boolean), mensajes = mensajesDe(charla), hoy = Number(ctx.today.date.slice(0, 4)), p0 = plano(mensajes.join("\n"));
  const dichos = `${mensajes.join("\n")}${/\b(?:este ano|this year)\b/.test(p0) ? ` ${hoy}` : ""}${/\b(?:ano pasado|last year)\b/.test(p0) ? ` ${hoy - 1}` : ""}${haceAnios(p0, hoy).map((n) => ` ${n}`).join("")}`;
  const t0 = Date.now(), r = await leerTodo(SISTEMA, `${en ? "Write everything in ENGLISH. Do not guess the gender: \"Server\", not \"Waitress\"." : "Escriba en español."} Este año es ${hoy}.${comoQuedo(d) ? `\n\nASÍ QUEDÓ EL CURRÍCULUM ANTES DEL ÚLTIMO MENSAJE: ${comoQuedo(d)}\nCópielo completo y cambie solo lo que dice el último mensaje: lo que agrega, corrige o pide quitar.` : ""}\n\nLO QUE ESCRIBIÓ LA PERSONA:${charla}`, ctx, 1500);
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
  const habla1 = (t: string) => sinPunto(t.replace(/(^|[,;]\s*|\s(?:and|y)\s+)(?:i|yo)\s+(?:(?:also|tambi[eé]n)\s+)?(?=\p{L}{3})/giu, "$1"));
  const filas = (typeof leidos === "string" ? [] : leidos).map((f) => Object.fromEntries(Object.entries(f).filter(([, v]) => v && v !== "-" && limpio(v))) as Fila).filter((f) => f.puesto || f.lugar || f.funciones).map((f): Fila => ({ ...f, ...(f.puesto ? { puesto: f.puesto.replace(/(?<!\p{L})(p)eon(?!\p{L})/iu, "$1eón") } : {}), ...(f.funciones ? { funciones: mayuscula(habla1(f.funciones)) } : {}) }));
  // «Empecé en la casa en 2019 y desde 2022 estoy en una barbería»: the first one is not «to date» because it has no end said.
  const tramos = mensajes.flatMap((m) => m.split(/[.;,\n]|\s(?:y|and|pero|but|despu[eé]s|luego|then)\s/i)).map(plano);
  for (const f of filas) {
    const a = /^(?:\d\d\/)?(\d{4}) – Present$/.exec(f.fechas ?? "")?.[1], suyos = a ? tramos.filter((x) => x.includes(a)) : [];
    if (a && suyos.length && suyos.every((x) => /\b(?:empece|comence|arranque|started|began)\b/.test(x) && !SIGUE_AHI.test(x)) && filas.some((x) => x !== f && /– Present$/.test(x.fechas ?? "") && Number(/\d{4}/.exec(x.fechas!)?.[0]) > Number(a))) f.fechas = f.fechas!.slice(0, f.fechas!.indexOf(" –"));
  }
  for (const f of filas) if (f.puesto && (plano(f.puesto) === plano(f.lugar ?? "") || /^(?:por cuenta propia|self-employed|freelance)$/i.test(f.puesto))) { f.lugar ||= f.puesto; delete f.puesto; }
  // «Kwame Mensah, 8888 3615, Liberia» is who they are, not a job.
  const suNombre = plano(cadena(r.nombre, 80) || txt(d.nombre)), esNombre = (v?: string) => !!v && suNombre.includes(" ") && plano(v) === suNombre;
  for (let i = filas.length - 1; i >= 0; i--) { const f = filas[i]; if (esNombre(f.lugar)) delete f.lugar; if (esNombre(f.puesto)) delete f.puesto; if (!f.puesto && !f.lugar && !f.funciones) filas.splice(i, 1); }
  // «Editora de video», answered where the place was asked, is the position again; no place is called like that.
  for (const f of filas) if (f.lugar && f.puesto && plano(f.lugar).split(" ")[0] === plano(f.puesto).split(" ")[0] && significa(f.lugar).length > 0 && significa(f.lugar).every((w) => significa(f.puesto!).includes(w))) delete f.lugar;
  // «Como seis años en una panadería» is how long, not six years ago.
  if (!haceAnios(p0, hoy).length) for (const f of filas) if (f.fechas) f.fechas = f.fechas.replace(/^hace /i, "");
  // «Asistente dental» is the job at the clinic, not what she does at home at the weekends.
  for (const f of filas) if (f.puesto && /^(?:(?:en )?(?:mi )?casa|por cuenta propia)$/.test(plano(f.lugar ?? "").replace(/^en /, "")) && /^(?:hago|i do|i make)\b/.test(plano(f.funciones ?? "")) && filas.some((x) => x !== f && plano(x.puesto ?? "") === plano(f.puesto!) && x.lugar && x.lugar !== f.lugar)) delete f.puesto;
  const quita = QUITA.test(plano(d.sin_leer ? mensajes.slice(-2).join(" ") : texto).replace(/['’]/g, " ")), deAntes = ((Array.isArray(d.trabajos) ? d.trabajos : []) as Fila[]).map((f) => Object.fromEntries(Object.entries(f).filter(([, v]) => v && v !== "-")) as Fila);
  // «Quite la vagoneta»: only what the message names goes; if it names nothing noted («borre eso»), the reading decides.
  const nombradas = new Set(significa(texto)), nombra = (x: string) => significa(x).some((w) => nombradas.has(w)), textoDe = (x: string | Fila) => (typeof x === "string" ? x : Object.entries(x).filter(([p, v]) => v !== "-" && ["puesto", "lugar", "funciones", "estudio"].includes(p)).map(([, v]) => v).join(" "));
  const algoNombrado = ["trabajos", "estudios", "habilidades", "idiomas"].some((k) => ((Array.isArray(d[k]) ? d[k] : []) as (string | Fila)[]).some((x) => nombra(textoDe(x)))), puedeIrse = (x: string | Fila) => quita && (!algoNombrado || nombra(textoDe(x)));
  // What was noted of a job, or closed because they do not remember it, does not go away because this reading left it out.
  const previos = ((Array.isArray(d.trabajos) ? d.trabajos : []) as Fila[]).filter((f) => !esNombre(f.lugar) && !esNombre(f.puesto)), libres = [...previos];
  for (const f of filas) {
    let k = libres.findIndex((a) => a.lugar && a.lugar !== "-" && f.lugar && enSusPalabras(a.lugar, f.lugar, 0.5)); if (k < 0) k = libres.findIndex((a) => a.puesto && f.puesto && plano(a.puesto) === plano(f.puesto) && !(a.lugar && f.lugar && a.lugar !== "-")); if (k < 0 && filas.length === previos.length && libres.length === 1) k = 0;
    if (k >= 0) { const [a] = libres.splice(k, 1); for (const p of ["puesto", "lugar", "fechas", "funciones"]) if (a[p] && !f[p] && !(puedeIrse(a) && a[p] !== "-")) f[p] = a[p]; }
  }
  if (filas.length < deAntes.length) for (const a of deAntes) if (!puedeIrse(a) && a.lugar && !esNombre(a.lugar) && !esNombre(a.puesto) && !filas.some((f) => enSusPalabras(a.lugar, `${f.lugar ?? ""} ${f.puesto ?? ""}`, 0.5))) filas.push(a);
  for (const f of filas) if (f.fechas && f.fechas !== "-") { // The year somebody left is the one of the job that already ends then, never the start of the current one.
 const otroCierra = /– Present$/.test(f.fechas) && filas.some((x) => x !== f && (x.fechas?.endsWith(`– ${f.fechas!.slice(0, f.fechas!.indexOf(" –"))}`) || new RegExp(`^(?:hasta|until) ${f.fechas!.slice(0, f.fechas!.indexOf(" –"))}$`, "i").test(x.fechas ?? ""))); if (!otroCierra) f.fechas = alSalir(f.fechas, mensajes); const a = previos.find((x) => x.fechas && x.fechas !== "-" && (x.lugar && x.lugar !== "-" ? x.lugar === f.lugar : x.puesto === f.puesto)); if (a) f.fechas = juntarFechas(a.fechas, f.fechas); }
  for (const f of filas) if (f.fechas && f.fechas !== "-" && !fechasDeEse(f, filas, trozos) && !previos.some((a) => a.fechas === f.fechas)) {
    // Years corrected without naming the job: the ones that share a year with those already noted.
    const suya = previos.find((a) => a.puesto && a.puesto === f.puesto || a.lugar && a.lugar === f.lugar), n = cifrasDe(suya?.fechas ?? "");
    if (!(quita && [...cifrasDe(f.fechas)].some((x) => x > 1900 && n.has(x)))) delete f.fechas;
  }
  const puesto = sinPunto(cadena(r.puesto, 120));
  if (puesto && enSusPalabras(puesto, dichos, 0.5)) nuevo.puesto = mayuscula(puesto);
  else if (r.da_igual_el_puesto === true && /\b(?:cualquier\w*|igual|sea|salga|haya|any\w*|whatever)\b/.test(p0)) nuevo.puesto = en ? "Open to different positions" : "Disponible para distintos puestos";
  // Never said what they are looking for: the trade of the most recent job, not of an old one.
  // «Asistente dental», on its own, answers what they look for: the weekend job does not take its place.
  const soloDicho = mensajes.some((m) => plano(sinPunto(m)) === plano(txt(nuevo.puesto)));
  if (filas[0]?.puesto && filas[0].puesto !== "-" && (!nuevo.puesto || !BUSCA.test(p0) && !soloDicho && filas.some((f) => plano(f.puesto ?? "") === plano(txt(nuevo.puesto))))) nuevo.puesto = filas[0].puesto;
  // «Es B2, no B1».
  const negadas = [...plano(texto).matchAll(/\b(?:no|not) (?:es |era |a |an |the |la |el )?([a-z0-9]{2,})/g)].map((m) => m[1]);
  const anotados = (k: string) => (!Array.isArray(d[k]) ? [] : (d[k] as (string | Fila)[]).map((x) => (typeof x === "string" ? x : x.estudio ?? "")).filter((x) => x && x !== "-" && !puedeIrse(x) && !negadas.some((w) => plano(x).split(/[^a-z0-9]+/).includes(w))));
  const poner = (k: string, v: unknown[]) => { if (v.length) nuevo[k] = v as Datos[string]; else if (Array.isArray(r[k])) delete nuevo[k]; };
  for (const f of filas) if (f.funciones) { f.funciones = /^(?:(?:english|spanish|french|espanol|ingles|frances|and|y)[ ,.]*)+$/.test(plano(f.funciones)) ? "" : sinLoVetado(f.funciones); if (!f.funciones) delete f.funciones; }
  poner("trabajos", filas);
  const fuente = dichos.replace(/['’]/g, " "), anios = (x: string) => [...cifrasDe(x)].every((n) => cifrasDe(fuente).has(n) || n === 1);
  const leidas = [...new Map((Array.isArray(r.estudios) ? r.estudios : []).slice(0, 12).flatMap((x): [string, Fila][] => { const f = filaLeida(x, hoy, en); return f ? [[JSON.stringify(f), f]] : []; })).values()].flatMap((f): Fila[] => {
    // Each part has to be theirs; the one that is not is asked.
    const g: Fila = { ...f }, suyo = (v: string, parte: number) => limpio(v) && anios(v) && enSusPalabras(v.replace(/\bsin terminar\b|\bincomplet[oa]\b|\bunfinished\b|\bcurso\b/gi, " "), conNombres, parte);
    if (g.estudio && !suyo(g.estudio, 0.6)) delete g.estudio;
    if (g.lugar && !suyo(g.lugar, 0.6)) delete g.lugar;
    if (g.fechas && !anios(g.fechas.replace(/^\d{2}\/|(?<= )\d{2}\//g, ""))) { if (/present|actual/i.test(g.fechas)) g.fechas = "Present"; else delete g.fechas; }
    // «Cuido a mi abuela hace 3 años» does not say when they studied.
    if (g.fechas && haceAnios(p0, hoy).some((n) => cifrasDe(g.fechas).has(n)) && !trozos.some((t, i) => haceAnios(mensajes[i] ?? "", hoy).some((n) => cifrasDe(g.fechas).has(n)) && (/^\[a la pregunta "[^\]]*(?:estudi|stud)/i.test(t) || /\b(?:estudi\w*|curs\w*|saqu\w*|gradu\w*|termin\w*|stud\w*|finished|graduat\w*)\b/.test(plano(mensajes[i] ?? "")))) && !cifrasDe(mensajes.join("\n")).has([...cifrasDe(g.fechas)][0])) delete g.fechas;
    // «Third year»: how far they are, when the reading left it out.
    if (g.estudio) { const van = mensajes.flatMap((m) => m.split(/[.;\n]+/)).filter((c) => enSusPalabras(g.estudio, c, 0.6)).map((c) => GRADO.exec(c)?.[0]).find(Boolean); if (van && !plano(g.estudio).includes(plano(van))) g.estudio = `${g.estudio}, ${van.toLowerCase()}`; }
    // Their own name, given while the institution was asked, is nobody's school.
    if (g.lugar && suNombre.includes(" ") && plano(g.lugar) === suNombre) delete g.lugar;
    return g.estudio || g.lugar || g.cuales ? [g] : [];
  });
  const ultimo = `${texto}\n${institucionesDe(texto)}`, notados = ((Array.isArray(d.estudios) ? d.estudios : []) as Fila[]).filter((f) => !negadas.some((w) => plano(f.lugar ?? "").split(/[^a-z0-9]+/).includes(w)) || !quita);
  const dice = (v: string, parte: string) => (parte === "lugar" && plano(v) === suNombre ? false : parte === "fechas" ? periodoDicho(texto, hoy, true).fechas === v || /\d{4}/.test(v) && [...cifrasDe(v)].every((n) => cifrasDe(texto).has(n) || cifrasDe(texto).has(n % 100)) : enSusPalabras(v, ultimo, 0.6));
  poner("estudios", mezclarEstudios(notados, leidas, dice, quita && leidas.length > 0 && (!algoNombrado || notados.some((x) => nombra(textoDe(x))))));
  cerrarOlvidadas(filas, (Array.isArray(nuevo.estudios) ? nuevo.estudios : []) as Fila[], trozos);
  poner("habilidades", conLoDeAntes(anotados("habilidades").filter((x) => !esDatoPersonal(x)), [...new Set(cadenas(r.habilidades, 14, 80).map(sinPunto).filter((x) => limpio(x) && !esDatoPersonal(x) && !IDIOMA_DICHO.test(plano(x)) && enSusPalabras(x, dichos, 0.6) && !soloNegado(x, dichos) && !(/\bremot|\bhibrid|\bhybrid|a distancia/.test(plano(x)) && !mensajes.some((m) => /\b(?:busco|quiero|quisiera|disponib\w*|puedo|prefiero|looking|want|available|can|prefer)\b/.test(plano(m)) && /\bremot|\bhibrid|\bhybrid|distancia/.test(plano(m)))) && !sinRespaldo(x.replace(/^(?:manejo|uso|disponibilidad|miembro|member) (?:del?|para|of(?: the)?) /i, ""), dichos).length).map(cualidad))]).filter((x) => plano(x) !== plano(txt(nuevo.puesto)) && !((nuevo.estudios ?? []) as Fila[]).some((e) => plano(e.estudio ?? "") === plano(x))).slice(0, 10));
  poner("idiomas", conLoDeAntes(anotados("idiomas"), [...new Set(cadenas(r.idiomas, 6, 80).filter((x) => { const m = IDIOMA_DICHO.exec(plano(x)); return !!m && enSusPalabras(x, dichos, 0.5) && !soloNegado(m[0], dichos); }).flatMap(idiomaConNivel).map((x) => x.replace(/(?<!\p{L})[abc][12](?![\p{L}\d])/giu, (n) => n.toUpperCase())).map((x) => (/\s|\(/.test(x) ? x : ((Array.isArray(d.idiomas) ? d.idiomas : []) as string[]).find((y) => plano(y).startsWith(`${plano(x)} `)) ?? x)))]));
  for (const k of ["nombre", "ubicacion"] as const) { const v = sinPunto(cadena(r[k], 80)); if (v && enSusPalabras(v, dichos, 1) && (k === "nombre" || dondeVive(v, mensajes, filas))) nuevo[k] = mayuscula(v); }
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
  const total = experienciaDicha(mensajes), hechos = [o.hechos(nuevo), total && `${total} ${en ? "of experience" : "de experiencia"}`].filter(Boolean).join("\n"), [propio0] = filas.length && cadena(r.resumen, 600) ? await sostener([cadena(r.resumen, 600)], (x) => limpio(x) && valeEnResumen(x, hechos, dichos), hechos, { ...ctx, ia: undefined }) : [""];
  // Nothing of the most recent job was left in it: the plain one says it.
  const ultima = filas[0], dicen = (x: string) => !ultima || ultima.puesto === "-" || [ultima.puesto, ultima.lugar, ultima.funciones].some((y) => y && y !== "-" && significa(y).some((w) => significa(x).includes(w)));
  const propio = propio0 && dicen(propio0) ? sinRepetir([propio0])[0].replace(/(^|[\s(])i(?=[\s'’])/g, "$1I").replace(/([^.!?])$/, "$1.") : "";
  const antes = txt(d.resumen), sirve = propio && propio.length >= 40 ? propio : antes.length >= 40 && antes.split(/(?<=[.!?])\s+/).every((x) => valeEnResumen(x, hechos, dichos)) ? antes : "";
  delete nuevo.resumen; delete nuevo.base;
  // After a slow reading, the plain one: nobody waits twice.
  const queda = sirve || (Date.now() - t0 > 5000 ? o.simple(nuevo) : "");
  if (queda) { nuevo.resumen = conExperiencia(queda, mensajes, en).replace(/(?<=\p{Ll} )(?:Una?|El|La|An?|The)(?= \p{Ll})/gu, (w) => w.toLowerCase()); nuevo.base = o.marca(nuevo); }
  return { datos: nuevo };
}
