import { definirFlujo, type Campo, type Datos, type Fila } from "@/lib/asistente/flujos/tipos";
import type { ToolContext } from "@/lib/asistente/types";
import type { CvEntry } from "@/lib/cv/model";
import { PLANTILLAS, aplicarPlantilla, type PlantillaId } from "@/lib/cv/diseno";
import { cartaInicial, masRecientePrimero, nombreDeArchivo, prellenar, type CvDocumento } from "@/lib/cv/documento";
import { MIN_RELATO, promptCrear, validarCrear } from "@/lib/cv/ia";
import { ES_GRATIS, PRECIO_DEL_DOCUMENTO, campoBase, campoDocumento, conArticulo, dicho, lista, mayuscula, minus, nombrePropio, plano, sinPunto, txt, una } from "./_comun";
import { enRenglones, estudioDicho, listaDicha, periodoEn, periodoVisible, trabajoDicho, esFuncion, trabajosDichos, type Trabajo } from "./historia";
import { cvEntero } from "./cv-entero";
import { aclaracionDe, campoCharla, campoPorAclarar, campoSinLeer } from "./entero";
import { sostener, valeEnResumen } from "./afirmaciones";
import { campoDichos, cualidad, idiomaConNivel, leerCv, misHabilidades } from "./lector";
import { huella, servidorDeDocumentos, suyo } from "./servidor";

/**
 * EL CURRÍCULUM, HECHO EN LA CONVERSACIÓN (22-dic-2026). Un trabajo a la vez,
 * solo con lo que la persona dice; el nombre y el contacto salen de su cuenta.
 * Queda en Mi panel › Currículum y se entrega en PDF con el mismo dibujo.
 */
const NADA = "-";
const OMITIR = [dicho("Omitir", "Skip")];
const NO_TIENE = /^(omitir|skip|no recuerdo|no me acuerdo|no se|ninguno|ninguna|nada|no|none|i don'?t remember|not sure|-)$/;
const oNada = (f: (t: string) => string) => (t: string) => (NO_TIENE.test(plano(t)) ? NADA : f(t));
const valor = (v?: string) => (!v || v === NADA ? "" : v);
/** Skipped at once: the whole row is left out. With a place or what was done, the row goes on without its position. */
const hayPuesto = (d: Datos) => d.puesto !== NADA || (!!valor(txt(d.lugar)) || !!valor(txt(d.funciones)));

/** Los trabajos, ordenados por el modelo si lo hay (cada dato se comprueba contra lo dicho) o por las reglas. */
async function leerTrabajos(texto: string, ctx: ToolContext): Promise<Trabajo[]> {
  const solos = trabajosDichos(texto);
  // El modelo tarda: solo para lo que las reglas no entendieron.
  const claro = solos.length > 0 && solos.every((t) => t.lugar && (t.fechas || !t.puesto) && t.puesto.length <= 60 && t.lugar.length <= 60);
  if (claro || !ctx.ia || texto.trim().length < MIN_RELATO) return solos;
  const r = await ctx.ia(promptCrear(texto, ctx.locale), 1200, (j) => validarCrear(j, texto, ctx.locale)).catch(() => null);
  const suyos = (r?.perfil.experience ?? []).map((e): Trabajo => ({ puesto: mayuscula(e.title), lugar: e.organization, fechas: e.period, funciones: e.description.replace(/^- /gm, "").replace(/\n/g, ". ") }));
  if (!suyos.length || suyos.length < solos.length) return solos;
  // Una fecha o un lugar que el modelo dejó por fuera no se pierde.
  return suyos.map((t, i) => (suyos.length === solos.length ? { ...t, lugar: t.lugar || solos[i].lugar, fechas: t.fechas || solos[i].fechas, funciones: t.funciones || solos[i].funciones } : t));
}
const aFila = (t: Trabajo): Fila => Object.fromEntries(Object.entries(t).filter(([, v]) => v)) as Fila;
export const trabajosDe = (d: Datos): Trabajo[] => (Array.isArray(d.trabajos) ? (d.trabajos as Fila[]) : [])
  .map((f) => ({ puesto: valor(f.puesto), lugar: valor(f.lugar), fechas: valor(f.fechas), funciones: valor(f.funciones) })).filter((t) => t.puesto || t.lugar || t.funciones).slice(0, 12);
export const estudiosDe = (d: Datos): CvEntry[] => (Array.isArray(d.estudios) ? (d.estudios as Fila[]) : []).flatMap((f) => (f.estudio ?? "").split(/\n+|;\s*/)).filter((x) => /\p{L}{2}/u.test(x)).map(estudioDicho).slice(0, 12);

export const CAMPOS_DE_CUENTA: Record<"nombre" | "correo" | "telefono", Campo> = {
  nombre: {
    clave: "nombre", tipo: "texto", max: 80, conSesion: true, extraer: false, etiqueta: dicho("Nombre", "Name"),
    pregunta: dicho("¿Cuál es su nombre completo?", "What is your full name?"),
    deLaCuenta: async (ctx) => (await servidorDeDocumentos.cuenta(ctx))?.nombre || null,
    leer: (t) => mayuscula(una(sinPunto(t.replace(/^\s*(?:me llamo|soy|mi nombre es|my name is|i am|i'm)\s+/i, "")), 80)),
    validar: (v) => (/\p{L}{2}/u.test(txt(v)) ? null : dicho("Escriba su nombre completo.", "Write your full name.")),
  },
  correo: { clave: "correo", tipo: "correo", obligatorio: false, conSesion: true, extraer: false, etiqueta: dicho("Correo", "Email"), pregunta: dicho("¿Qué correo pongo?", "Which email should I use?"), deLaCuenta: async (ctx) => (await servidorDeDocumentos.cuenta(ctx))?.correo || null },
  telefono: { clave: "telefono", tipo: "telefono", obligatorio: false, conSesion: true, extraer: false, etiqueta: dicho("Teléfono", "Phone"), pregunta: dicho("¿Qué teléfono pongo?", "Which phone number should I use?"), deLaCuenta: async (ctx) => (await servidorDeDocumentos.cuenta(ctx))?.telefono || null },
};

/** «…, saqué bachillerato en 2018 y sé Excel»: each fact of the first message goes to its own question. */
const OTRO_DATO = /(?:[,.;]\s*|\s+)(?:y\s+|and\s+)?(?=(?:saqu[eé]|estudi[eé]|me gradu[eé]|s[eé]|manejo|hablo|i (?:studied|graduated|know|speak))\s)/iu;
const datosDe = (t: string, empieza: RegExp) => (PEDIDO.test(t) ? t.replace(PEDIDO, " ").split(OTRO_DATO).filter((x) => empieza.test(x)).map((x) => sinPunto(x)) : []);
const IDIOMA = /^(?:espanol|ingles|frances|portugues|italiano|aleman|mandarin|lesco|english|spanish|french|portuguese|german|italian)\b/;
const PEDIDO = /^.*?\b(?:curr[ií]culum|curr[ií]culo|cv|hoja de vida|r[eé]sum[eé])\b\s*/i;
/** «Create my résumé, I am a preschool teacher». */
const SOY = /(?<!\p{L})(?:soy|i am|i'm)\s+(?:una?\s+|an?\s+)?([^,.;\n]{3,50}?)(?=\s+(?:y|and|con|with)\s|[,.;\n]|$)/iu;
/** Said at another question, this is a study («bachillerato completo», «noveno año»). */
const ES_ESTUDIO = /^(?:(?:tengo|saque|termine|llegue a|estudie|hice|i (?:have|finished|studied)) )?(?:(?:el|la|un|una|a|my) )?(?:bachillerato|bachiller|noveno|octavo|septimo|sexto|decimo|undecimo|quinto ano|colegio|escuela|primaria|secundaria|tecnico|tecnica|diplomado|licenciatura|maestria|universidad|high school|college|bachelor|degree|diploma)\b/;
const LICENCIA = /\blicen(?:cia|se)\b(?:\s+(?:de\s+conducir\s+)?(?:tipo\s+)?([a-e]-?\d))?/i;
/** «Vivo en Turrialba»: the place of the résumé. Never asked. */
const ubicacion: Campo = { clave: "ubicacion", tipo: "texto", max: 80, callado: true, extraer: false, etiqueta: dicho("Vive en", "Lives in"), alias: ["ubicacion", "lugar donde vivo", "location"], pregunta: dicho("¿Dónde vive?", "Where do you live?") };
const HISTORIA = /^\s*(?:(?:pues|bueno|yo)\s+)*(?:he trabajado|trabaj[eé]|fui|estuve|i(?: have|'ve)? worked|i was)(?!\p{L})/iu;
/** What the person says of themselves at any question, in its own place. */
export function datosPropios(t0: string, d: Datos, clave: string): Datos | null {
  const t = plano(t0), n = nombrePropio(t0);
  if (n) return clave === "nombre" ? null : { ...d, nombre: n };
  const vive = /^\s*(?:yo\s+)?(?:vivo|soy|resido|i live|i'm from|i am from)\s+(?:en|de|in)?\s*(\p{L}[\p{L}\s,.]{2,60})$/iu.exec(t0)?.[1];
  if (vive && /^\s*(?:yo\s+)?(?:vivo|resido|i live)/i.test(t0)) return { ...d, ubicacion: mayuscula(sinPunto(vive)) };
  // A phone number, whatever was asked; «2019 2022» are years.
  const fono = /(?:^|\D)(?:\+?506[\s-]?)?([2-8]\d{3})[\s-]?(\d{4})(?!\d)/.exec(t0);
  if (fono && clave !== "telefono" && t.split(" ").length <= 8 && (/\b(?:tel\w*|cel\w*|numero|whats\w*|phone|number)\b/.test(t) || !/\p{L}/u.test(t0) && !/^(?:19|20)/.test(fono[1]))) return { ...d, telefono: fono[1] + fono[2] };
  // «No estudié más que la escuela» while the jobs are asked.
  const hasta = /^\s*(?:yo\s+)?(?:no\s+estudi[eé]\s+m[aá]s\s+que|s[oó]lo\s+(?:estudi[eé]|tengo|llegu[eé]\s+(?:a|hasta))|estudi[eé]\s+hasta|i\s+only\s+(?:finished|have|studied))\s+(.{3,80})$/iu.exec(t0)?.[1];
  if (hasta && ES_ESTUDIO.test(plano(hasta))) return { ...d, estudios: [...((Array.isArray(d.estudios) ? d.estudios : []) as Fila[]), { estudio: mayuscula(sinPunto(hasta.replace(/^(?:la|el|the)\s+/i, ""))) }].slice(0, 12) };
  if (!clave.startsWith("estudios") && t.split(" ").length <= 9 && ES_ESTUDIO.test(t)) {
    const hay = (Array.isArray(d.estudios) ? d.estudios : []) as Fila[];
    return { ...d, estudios: [...hay, { estudio: mayuscula(sinPunto(t0.replace(/^\s*(?:tengo|saqu[eé]|termin[eé]|i have|i finished)\s+/i, ""))) }].slice(0, 12) };
  }
  if (clave === "puesto" && HISTORIA.test(t0)) {
    const suyos = trabajosDichos(t0).filter((x) => x.puesto);
    if (suyos.length) return { ...d, trabajos: [...((Array.isArray(d.trabajos) ? d.trabajos : []) as Fila[]), ...suyos.map(aFila)].slice(0, 12) };
  }
  // «Español», «manejo mezcladora y sé leer planos» where something else was asked.
  const partes = listaDicha(t0, 6);
  if (clave !== "idiomas" && clave !== "habilidades" && t.split(" ").length <= 9 && partes.length && partes.every((x) => IDIOMA.test(plano(x).replace(/^(?:hablo|i speak) /, "")))) return { ...d, idiomas: [...new Set([...lista(d.idiomas), ...partes.map((x) => mayuscula(x.replace(/^\s*(?:hablo|i speak)\s+/i, "")))])].slice(0, 6) };
  if (clave !== "habilidades" && !clave.endsWith(".") && t.split(" ").length <= 14 && /^(?:y |tambien )*(?:manejo|se (?!me|que)[a-z]+(?:ar|er|ir)|domino|i know how|i can) ?/.test(t)) return { ...d, habilidades: [...new Set([...lista(d.habilidades), ...listaDicha(t0.replace(/\s+(?:y|and)\s+/gi, ", ")).map((x) => mayuscula(sinPunto(x.replace(/^\s*(?:s[eé]|i know how to|i can)\s+/i, ""))))])].slice(0, 10) };
  if (clave !== "habilidades") {
    const m = t.split(" ").length <= 7 ? LICENCIA.exec(t0) : null;
    if (m && /^(?:y |tambien )*(?:tengo|saque|licencia|i have|driver)/.test(t)) return { ...d, habilidades: [...new Set([...lista(d.habilidades), mayuscula(sinPunto(t0.replace(/^\s*(?:y\s+)?(?:tambi[eé]n\s+)?(?:tengo|saqu[eé]|i have)\s+(?:(?:la|una|a)\s+)?/i, "")))])].slice(0, 10) };
  }
  return null;
}
const puesto: Campo = {
  clave: "puesto", tipo: "texto", max: 120, alias: ["puesto", "position", "titulo"],
  // Asked twice: the last job says it.
  porDefecto: (d) => trabajosDe(d)[0]?.puesto || null, etiqueta: dicho("Puesto u oficio", "Position or trade"),
  ayuda: dicho("Ponga el trabajo que quiere conseguir o el que sabe hacer, por ejemplo: cajera, chofer o secretaria.", "Put the job you want or the one you know how to do, for example: cashier, driver or secretary."),
  pregunta: dicho("¿Qué puesto busca o a qué se dedica?", "What position are you looking for, or what do you do?"),
  leer: (t) => mayuscula(una(sinPunto(t.replace(/^\s*(?:(?:busco|quiero|soy|para|de|como|un|una|puesto|trabajo|trabajar|empleo|I am|I'm|an?|as|for|looking for|job)\s+)+/i, "")), 120)),
  extraer: (t) => { const m = /^(?:de|para(?: el puesto de| un puesto de| trabajar (?:de|como))?|como|as(?: an?)?|for(?: an?)?)\s+([^,.;\n]{3,60})/i.exec(t.replace(PEDIDO, "")); const soy = PEDIDO.test(t) ? SOY.exec(t.replace(PEDIDO, ""))?.[1] : null; if (soy) return mayuscula(sinPunto(soy)); return PEDIDO.test(t) && m && !/^(?:mi|un trabajo|una empresa|mí|my|work|jobs?|me)\b/i.test(m[1]) ? mayuscula(sinPunto(m[1])) : null; },
  validar: (v) => (/\p{L}{3}/u.test(txt(v)) && !/^(?:I |yo )?(?:worked|trabaj[eé])\s/iu.test(txt(v)) ? null : dicho("Dígame el puesto, por ejemplo: cajera.", "Tell me the position, for example: cashier.")),
};
const trabajos: Campo = {
  clave: "trabajos", tipo: "grupo", obligatorio: false, max: 12, etiqueta: dicho("Experiencia", "Experience"),
  pregunta: dicho("¿Cuál fue su último trabajo?", "What was your last job?"),
  otra: dicho("¿Tuvo otro trabajo?", "Did you have another job?"),
  // «Chofer en Dos Pinos de 2018 a 2023, repartía leche» while only the place was asked.
  filaEntera: (t, f) => {
    // «Revisaba bultos y hacía rondas» where the position was asked: it is what they did.
    if (f.lugar && !f.puesto && !f.funciones && esFuncion(t)) return { ...f, puesto: NADA, fechas: f.fechas || NADA, funciones: mayuscula(sinPunto(t)).slice(0, 900) };
    const r = t.length > 18 ? trabajosDichos(t) : []; return r.length === 1 && r[0].lugar && r[0].fechas ? { ...f, ...aFila({ ...r[0], puesto: r[0].puesto || f.puesto || "", funciones: r[0].funciones || f.funciones || NADA }) } : null; },
  campos: [
    {
      clave: "puesto", tipo: "texto", max: 160, etiqueta: dicho("Trabajo", "Job"),
      pregunta: (f) => (f.lugar || f.funciones ? dicho("¿Qué puesto tenía ahí? Por ejemplo: cajera.", "What was your position there? For example: cashier.") : dicho("Cuénteme de un trabajo que ha tenido: el puesto, el lugar, los años y qué hacía. Por ejemplo: cajera en un supermercado de 2019 a 2022, atendía clientes.", "Tell me about a job you have had: the position, the place, the years and what you did. For example: cashier at a supermarket from 2019 to 2022, served customers.")),
      // Omitido, la fila queda vacía: no se pregunta nada más de ella ni sale en el currículum.
      sugerencias: OMITIR, leer: oNada((t) => mayuscula(una(sinPunto(t), 160))),
    },
    { clave: "lugar", aplica: hayPuesto, tipo: "texto", max: 160, etiqueta: dicho("Lugar", "Place"), pregunta: dicho("¿En qué lugar o empresa fue?", "Where was it?"), sugerencias: [dicho("Por cuenta propia", "Self-employed"), ...OMITIR], leer: oNada((t) => mayuscula(una(sinPunto(t.replace(/^\s*(?:en|at|in)\s+/i, "")), 160))) },
    { clave: "fechas", aplica: hayPuesto, tipo: "texto", max: 40, etiqueta: dicho("Años", "Years"), pregunta: dicho("¿De qué año a qué año? Por ejemplo: 2019 a 2022, o desde 2023.", "From what year to what year? For example: 2019 to 2022, or since 2023."), sugerencias: OMITIR, leer: oNada((t) => periodoEn(t).fechas || "?"), validar: (v) => (txt(v) === "?" ? dicho("Escríbalo así: 2019 a 2022. Si no recuerda, toque Omitir.", "Write it like this: 2019 to 2022. If you don't remember, tap Skip.") : null), mostrar: (v) => txt(v) },
    { clave: "funciones", aplica: hayPuesto, tipo: "texto", max: 900, etiqueta: dicho("Qué hacía", "What you did"), pregunta: dicho("¿Qué hacía ahí? Dos o tres cosas bastan.", "What did you do there? Two or three things are enough."), sugerencias: OMITIR, leer: oNada((t) => mayuscula(t.trim().slice(0, 900))) },
  ],
  leer: async (t, ctx) => { if (NO_TIENE.test(plano(t)) || /\?\s*$/.test(t)) return null; const r = await leerTrabajos(t, ctx); return r.length ? r.map(aFila) : null; },
  // Solo si el mensaje que pide el currículum cuenta un trabajo con su lugar o sus años.
  extraer: async (t, ctx) => {
    const m = /(?<!\p{L})(?:trabaj[eéo]|he trabajado|fui|estuve|i worked|worked|i was)(?!\p{L})[\s\S]+/iu.exec(t);
    const r = PEDIDO.test(t) && m ? (await leerTrabajos(m[0].split(OTRO_DATO)[0], ctx)).filter((x) => x.lugar || x.fechas) : [];
    // A job told with its place is kept; what was not said stays empty and can be added on the summary.
    return r.length ? r.map((x) => (x.puesto ? { lugar: NADA, fechas: NADA, funciones: NADA, ...aFila(x) } : aFila(x))) : null;
  },
  mostrar: (_v, ctx, d) => trabajosDe(d).map((t) => [[t.puesto, t.lugar].filter(Boolean).join(", ") + (t.fechas ? ` (${periodoVisible(t.fechas, ctx.locale === "en")})` : ""), t.funciones].filter(Boolean).join("\n")).join("\n\n"),
};
const estudios: Campo = {
  clave: "estudios", tipo: "grupo", obligatorio: false, max: 12, etiqueta: dicho("Estudios", "Education"),
  extraer: (t) => { const x = datosDe(t, /^(?:saqu|estudi|me gradu|i (?:studied|graduated))/i); return x.length ? x.map((estudio) => ({ estudio })) : null; },
  pregunta: dicho("¿Qué estudió?", "What did you study?"), otra: dicho("¿Agrega otro estudio o curso?", "Do you want to add another study or course?"),
  campos: [{ clave: "estudio", tipo: "texto", max: 600, sugerencias: OMITIR, etiqueta: dicho("Estudio", "Study"), pregunta: dicho("¿Qué estudió, dónde y en qué año? Por ejemplo: Bachillerato en el Liceo de Atenas, 2015.", "What did you study, where and in what year? For example: High school diploma at Liceo de Atenas, 2015."), leer: oNada((t) => t.trim().slice(0, 600)) }],
  mostrar: (_v, ctx, d) => estudiosDe(d).map((e) => [e.title, e.organization].filter(Boolean).join(", ") + (e.period ? ` (${periodoVisible(e.period, ctx.locale === "en")})` : "")).join("\n"),
};
const habilidades = (falta: boolean): Campo => ({
  clave: "habilidades", tipo: "lista", obligatorio: falta, max: 80,
  extraer: (t) => { const x = datosDe(t, /^(?:s[eé]|manejo|i know)\s/i).flatMap((s) => listaDicha(s)); return x.length ? x : null; },
  // «Español nativo, inglés básico» answers the next question.
  desvio: (t) => { const x = listaDicha(t, 6); return x.length && x.every((i) => IDIOMA.test(plano(i))) ? { datos: { idiomas: x } } : null; },
  etiqueta: dicho("Habilidades", "Skills"),
  pregunta: dicho("¿Qué sabe hacer bien? Escríbalo separado por comas, por ejemplo: servicio al cliente, Excel, licencia B1.", "What are you good at? Separate with commas, for example: customer service, Excel, driver's license."),
  leer: (t) => listaDicha(t).map(cualidad),
});
const idiomas: Campo = {
  clave: "idiomas", tipo: "lista", obligatorio: false, max: 80, extraer: false, etiqueta: dicho("Idiomas", "Languages"),
  pregunta: dicho("¿Qué idiomas habla y en qué nivel?", "Which languages do you speak, and at what level?"),
  sugerencias: [dicho("Español nativo", "Native English"), dicho("Español nativo, inglés básico", "Native English, basic Spanish"), dicho("Español nativo, inglés avanzado", "Native English, advanced Spanish")],
  // Something else said here is not a language.
  leer: (t) => { const x = listaDicha(t, 6).flatMap(idiomaConNivel); return x.length ? x : null; },
};
const plantilla: Campo = {
  clave: "plantilla", tipo: "opcion", obligatorio: false, callado: true, extraer: false, etiqueta: dicho("Diseño", "Design"),
  pregunta: dicho("¿Qué diseño prefiere? Si no sabe cuál, Clásica sirve para todo.", "Which design do you prefer? If you are not sure, Classic works for everything."),
  opciones: PLANTILLAS.map((p) => ({ id: p.id, es: p.nombre.es, en: p.nombre.en })),
};
/** Se escribe solo con lo dicho; en el resumen se lee completo y se puede cambiar. */
const resumen: Campo = {
  clave: "resumen", tipo: "texto", generado: true, max: 600, etiqueta: dicho("Presentación", "Summary"),
  pregunta: dicho("¿Cómo quiere que diga la presentación?", "What should the summary say?"),
};

/** Sin modelo: una o dos oraciones que solo repiten los hechos. */
export function resumenSimple(d: Datos, en: boolean): string {
  const reciente = masRecientePrimero(trabajosDe(d).filter((x) => x.puesto).map((x) => ({ title: x.puesto, organization: x.lugar, period: x.fechas, description: "" })))[0], t = reciente && { puesto: reciente.title, lugar: reciente.organization.replace(/^(?:una?|an?|the|la|el)\s/i, (w) => w.toLowerCase()) }, h = lista(d.habilidades).slice(0, 3).map(minus), y = en ? "and" : "y";
  const junta = (x: string[]) => (x.length > 1 ? `${x.slice(0, -1).join(", ")} ${y} ${x.at(-1)}` : x[0] ?? "");
  return [
    t ? (en ? `I have worked as ${conArticulo(minus(t.puesto))}${t.lugar && t.lugar !== "Self-employed" ? ` at ${t.lugar}` : ""}.` : `Tengo experiencia como ${minus(t.puesto)}${t.lugar && t.lugar !== "Por cuenta propia" ? ` en ${t.lugar}` : ""}.`) : txt(d.puesto) && !trabajosDe(d).length && !/^(?:Disponible para|Open to)/.test(txt(d.puesto)) ? (en ? `I am looking for a job as ${conArticulo(minus(txt(d.puesto)))}.` : `Busco trabajo como ${minus(txt(d.puesto))}.`) : "",
    misHabilidades(h, en, junta),
  ].filter(Boolean).join(" ");
}
const relato = (d: Datos) => [...trabajosDe(d).map((t) => [t.puesto, t.lugar, t.fechas, t.funciones].filter(Boolean).join(", ")), ...estudiosDe(d).map((e) => [e.title, e.organization, e.period].filter(Boolean).join(", ")), lista(d.habilidades).join(", "), lista(d.idiomas).join(", ")].filter(Boolean).join("\n");

/** What of their contact they do not want in it: «correo,telefono». */
const campoSinContacto: Campo = { ...campoSinLeer, clave: "sin_contacto", max: 20 };
/** What the summary was written from: with the same, it is not written again. */
const marcaDe = (d: Datos, ctx: ToolContext) => huella([relato(d), txt(d.puesto), ctx.locale]);
export function cvDe(d: Datos, idioma: "es" | "en", cuenta: { ubicacion?: string; enlace?: string; nombre?: string; correo?: string } = {}): CvDocumento {
  const base = prellenar({
    nombre: txt(d.nombre) || cuenta.nombre, correo: txt(d.sin_contacto).includes("correo") ? "" : txt(d.correo) || cuenta.correo, telefono: txt(d.sin_contacto).includes("telefono") ? "" : txt(d.telefono).replace(/^(\d{4})(\d{4})$/, "$1-$2"), ubicacion: txt(d.ubicacion) || cuenta.ubicacion, enlace: cuenta.enlace, idiomas: lista(d.idiomas),
    cv: { experience: trabajosDe(d).map((t) => ({ title: t.puesto || t.lugar || (idioma === "en" ? "Work experience" : "Experiencia laboral"), organization: t.puesto ? t.lugar : "", period: t.fechas, description: enRenglones(t.funciones) })), education: estudiosDe(d), skills: lista(d.habilidades) },
  }, idioma);
  return { ...base, titular: txt(d.puesto), resumen: txt(d.resumen), habilidades: lista(d.habilidades).slice(0, 10), sugeridas: [], diseno: aplicarPlantilla((txt(d.plantilla) || "clasica") as PlantillaId) };
}

const soloSuyo = (p: { system: string; user: string }, en: boolean) => ({ ...p, user: `${p.user}\n\n${en ? '"resumen": two natural sentences in the first person ("I worked", "I have"), only with facts above and in the same words. What they still do goes in the present. No quality, skill or experience that is not written there.' : '"resumen": dos oraciones naturales en primera persona ("Trabajé", "Tengo"), solo con los hechos de arriba y con esas mismas palabras. Lo que hace ahora va en presente. Ninguna cualidad, habilidad ni experiencia que no esté escrita ahí.'}` });
export async function corregirCv(texto: string, d: Datos, ctx: ToolContext): Promise<Datos | null> {
  const t = plano(texto), trabajo = (Array.isArray(d.trabajos) ? d.trabajos : []) as Fila[], estudio = (Array.isArray(d.estudios) ? d.estudios : []) as Fila[];
  const mas = /^(?:y )?(?:agreg|sum|anad|inclu|pong|add|also|include)\w*\s/.test(t) || /^(?:tambien|also)\b/.test(t);
  const resto = sinPunto(texto.replace(/^\s*(?:y\s+)?(?:(?:agreg|sum|a[ñn]ad|inclu|pong)\w*|add|also|include|tambi[eé]n)\s+(?:tambi[eé]n\s+)?(?:que\s+|that\s+)?/i, "").replace(/^(?:(?:otro|otra|un|una|el|la|mi|another|an?|the|my)\s+)?(?:trabajo|experiencia|estudio|curso|habilidad(?:es)?|idiomas?|job|experience|study|skills?|languages?)\s*(?:de|como|:|as)?\s*/i, ""));
  if (mas && resto) {
    if (/\b(idioma|language|ingles|espanol|frances|portugues|italiano|aleman|mandarin|lesco|english|spanish|french|portuguese|german)\b/.test(t)) return { ...d, idiomas: [...lista(d.idiomas), ...listaDicha(resto)].slice(0, 6) };
    if (/\b(estudi\w*|curse|curso|bachiller\w*|tecnico|universidad|colegio|titulo|diploma|stud\w*|course|degree|school)\b/.test(t)) return { ...d, estudios: [...estudio, { estudio: resto }].slice(0, 12) };
    const j = trabajoDicho(resto);
    if (/\b(trabaj\w*|experiencia|worked|job|experience|fui)\b/.test(t) || (j.lugar && j.fechas)) return { ...d, trabajos: [...trabajo, ...(await leerTrabajos(resto, ctx)).map(aFila)].slice(0, 12) };
    return { ...d, habilidades: [...new Set([...lista(d.habilidades), ...listaDicha(resto)])].slice(0, 10) };
  }
  if (/^(?:por favor )?(?:quit|elimin|borr|saqu|remov|delet)\w*/.test(t)) {
    const claves = (x: string) => plano(x).match(/[a-z0-9]{3,}/g) ?? [], dichas = new Set(claves(texto)), calza = (x: string) => claves(x).some((w) => dichas.has(w) && !/^(trabajo|estudio|como|para|job|the|quite|del|los|las)$/.test(w));
    const sin = <T,>(l: T[], f: (x: T) => string) => { const r = l.filter((x) => !calza(f(x))); return l.length - r.length === 1 ? r : null; };
    const j = sin(trabajosDe(d), (x) => `${x.puesto} ${x.lugar}`); if (j) return { ...d, trabajos: j.map(aFila) };
    const e = sin(estudio, (x) => x.estudio ?? ""); if (e) return { ...d, estudios: e };
    const h = sin(lista(d.habilidades), (x) => x); if (h) return { ...d, habilidades: h };
    const i = sin(lista(d.idiomas), (x) => x); if (i) return { ...d, idiomas: i };
    return null;
  }
  // Las fechas de un trabajo, dichas aparte: «en Walmart fue de 2018 a 2022».
  const { fechas } = periodoEn(texto);
  if (fechas && /(?:19|20)\d\d/.test(fechas)) {
    const hay = trabajosDe(d), i = hay.length === 1 && !estudio.length ? 0 : hay.findIndex((x) => (plano(`${x.puesto} ${x.lugar}`).match(/[a-z]{4,}/g) ?? []).some((w) => t.includes(w)));
    if (i >= 0) return { ...d, trabajos: hay.map((x, k) => aFila(k === i ? { ...x, fechas } : x)) };
  }
  const diseno = PLANTILLAS.find((p) => new RegExp(`\\b(?:${plano(p.nombre.es)}|${plano(p.nombre.en)})\\b`).test(t));
  return diseno && /\b(diseno|plantilla|design|template|estilo|style)\b/.test(t) ? { ...d, plantilla: diseno.id } : null;
}

const SIN_CEDULA = dicho("No. El currículum va sin número de cédula ni de pasaporte.", "No. The resume goes without any ID or passport number.");
export default definirFlujo({
  id: "hacer_cv",
  titulo: dicho("Currículum", "Resume"),
  description: "Hacer el currículum de la persona en la conversación: puesto, trabajos, estudios, habilidades e idiomas. Entrega el PDF ahí mismo.",
  auth: "signed_in",
  pantalla: "cv",
  trabajando: dicho("Redactando su currículum...", "Writing your resume..."),
  confirmar: dicho("Crear currículum", "Create resume"),
  empieza: /\b(hacer|haga(me)?|haz|crear|cree(me)?|armar|arme(me)?|preparar|prepare(me)?|redactar|redacte(me)?|escribir|generar|quiero|necesito|ocupo|make|create|write|build|prepare|need|want)( me)?( a| an| un| el| mi| my| otro| nuevo| new){0,2} (curriculum|curriculo|cv|hoja de vida|resume)\b|^(mi |un |my )?(curriculum|curriculo|cv|hoja de vida|resume)$/,
  documento: { campo: "documento", esSuyo: (id, ctx) => suyo("cv", id, ctx) },
  campos: (d) => [campoDocumento, campoCharla, campoSinLeer, campoDichos, campoSinContacto, campoPorAclarar, puesto, trabajos, aclaracionDe(d), estudios, habilidades(!trabajosDe(d).length && !estudiosDe(d).length), idiomas, ubicacion, CAMPOS_DE_CUENTA.nombre, CAMPOS_DE_CUENTA.telefono, CAMPOS_DE_CUENTA.correo, plantilla, resumen, campoBase],
  corregir: corregirCv,
  entero: (t, donde, ctx) => cvEntero(t, donde, ctx, { hechos: relato, simple: (d) => resumenSimple(d, ctx.locale === "en"), marca: (d) => marcaDe(d, ctx) }),
  pide: ["trabajos", "aclaracion", "estudios", "habilidades", "idiomas"],
  lector: leerCv,
  siempre: (t, d, _ctx, clave) => { if (PRECIO_DEL_DOCUMENTO.test(plano(t))) return { datos: d, aviso: ES_GRATIS }; if (/\?\s*$/.test(t) && /\b(?:cedula|dimex|pasaporte|passport|id number|identificacion)\b/.test(plano(t))) return { datos: d, aviso: SIN_CEDULA }; const n = datosPropios(t, d, clave); return n ? { datos: n } : null; },
  async preparar(d, ctx) {
    const hechos = relato(d), marca = marcaDe(d, ctx);
    if (txt(d.resumen) && d.base === marca) return d;
    const en = ctx.locale === "en", simple = resumenSimple(d, en);
    // The position they want is not among the facts, so it cannot come back as experience. Without a job told, the plain text: what they are looking for.
    const r = ctx.ia && trabajosDe(d).length && hechos.length >= MIN_RELATO ? await ctx.ia(soloSuyo(promptCrear(hechos, ctx.locale), en), 1200, (j) => validarCrear(j, hechos, ctx.locale)).catch(() => null) : null;
    const [propio] = r?.resumen ? await sostener([r.resumen], (x) => valeEnResumen(x, hechos, txt(d.dichos) || hechos), hechos, ctx) : [""];
    // What was left may say less than the plain one.
    const texto = una(propio && propio.length >= Math.min(simple.length, (r?.resumen ?? "").length * 0.6) ? propio : simple, 600);
    return texto ? { ...d, resumen: texto, base: marca } : d;
  },
  async execute(d, ctx) {
    const en = ctx.locale === "en", cuenta = await servidorDeDocumentos.cuenta(ctx);
    if (!cuenta) return { ok: false, error: en ? "Your session expired. Sign in again; your answers are still here." : "Su sesión expiró. Entre de nuevo; lo que contestó sigue aquí." };
    const cv = cvDe(d, ctx.locale, cuenta), id = txt(d.documento);
    const r = await servidorDeDocumentos.guardarDocumento({ id, tipo: "cv", titulo: txt(d.puesto), cv, carta: cartaInicial(cv) }, ctx);
    if (!r.ok) return r;
    return {
      ok: true, href: `${en ? "/en" : ""}/dashboard/profesional?tab=cv`, ctaLabel: en ? "Open in My panel" : "Abrir en Mi panel",
      text: en ? "Done. Here is your resume. If you want to change something, just tell me and I'll make it again." : "Listo. Aquí está su currículum. Si quiere cambiar algo, dígamelo y lo hago de nuevo.",
      archivo: { name: nombreDeArchivo(cv.nombre, "CV", cv.idioma), mime: "application/pdf", url: `/api/cv/documento/${id}` },
    };
  },
});
