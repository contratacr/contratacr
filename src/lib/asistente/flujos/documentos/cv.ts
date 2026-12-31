import { esDePila } from "@/lib/asistente/nombres-de-pila";
import { definirFlujo, type Campo, type Datos, type Fila } from "@/lib/asistente/flujos/tipos";
import { precioDeUnServicio } from "@/lib/asistente/objetivo";
import type { ToolContext } from "@/lib/asistente/types";
import type { CvEntry } from "@/lib/cv/model";
import { PLANTILLAS, aplicarPlantilla, type PlantillaId } from "@/lib/cv/diseno";
import { cartaInicial, masRecientePrimero, nombreDeArchivo, prellenar, type CvDocumento } from "@/lib/cv/documento";
import { MIN_RELATO, promptCrear, validarCrear } from "@/lib/cv/ia";
import { ES_GRATIS, PRECIO_DEL_DOCUMENTO, campoBase, campoDocumento, cargoSinGritar, conArticulo, di, dicho, lista, mayuscula, minus, nombrePropio, plano, sinGritar, sinPunto, txt, una } from "./_comun";
import { enRenglones, listaDicha, periodoEn, periodoVisible, trabajoDicho, esFuncion, sinHasta, trabajosDichos, type Trabajo } from "./historia";
import { chipsDeLugar, comoEntrada, contestaEstudio, estudiosDichos, incompleta, periodoDicho, pideFechas, pideLugar, preguntaDeFechas, preguntaDeLugar, preguntaDeTitulo } from "./estudios";
import { bienEscrito, institucion, nombreDeLugar } from "./instituciones";
import { conExperiencia, cvEntero, esDatoPersonal } from "./cv-entero";
import { campoCharla, campoSinLeer, conMensaje, mensajesDe } from "./entero";
import { sostener, valeEnResumen } from "./afirmaciones";
import { juntarFechas, noRecuerdaFecha, otraFecha } from "./fechas";
import { IDIOMA_DICHO, campoDichos, cualidad, idiomaConNivel, leerCv, misHabilidades } from "./lector";
import { OFRECE_COPIA, SIN_TRADUCIR, campoIdioma, campoLengua, campoTraduccion, chipsDeIdioma, conTraduccion, directaDe, enLengua, filaDeTraduccion, idiomaDe, lenguaDe, pasoDe, periodoEnIdioma, piezasDe, type Idioma } from "./idioma";
import { huella, servidorDeDocumentos, suyo } from "./servidor";
import { campoCorreccion, campoCorrige, enVezDe, reemplazo } from "./correccion";
import { reglasDeCv } from "./cv-reglas";
import { empleador, nombreYResto, pareceCargo } from "./nombres";

/**
 * EL CURRÍCULUM, HECHO EN LA CONVERSACIÓN (22-dic-2026). Un trabajo a la vez,
 * solo con lo que la persona dice; el nombre y el contacto salen de su cuenta.
 * Queda en Mi panel › Currículum y se entrega en PDF con el mismo dibujo.
 */
const NADA = "-";
const anio = (ctx: Pick<ToolContext, "today">) => Number(ctx.today.date.slice(0, 4));
const OMITIR = [dicho("Omitir", "Skip")];
const NO_TIENE = /^(omitir|skip|no recuerdo|no me acuerdo|no se|ninguno|ninguna|nada|no|nop|nope|none|nothing|nothing else|(?:eso )?nada mas(?: eso)?|(?:solo )?eso(?: es todo)?|eso no ?mas|that'?s (?:it|all)|n\/a|no tengo|i don'?t remember|not sure|-|ya|listo|(?:ya )?asi(?: esta bien| dejelo| nomas)?|dejelo asi|that'?s fine|nah|nel|nothing really|not really|nada en realidad|si asi|ya esta|ok|no se (?:las|la|el) (?:fechas?|anos?))$/;
/** «Sí» where a position was asked says none. */
const SOLO_SI = /^(?:si|sip|claro|correcto|ok|okay|yes|yep|yeah|sure|asi es)$/;
const oNada = (f: (t: string) => string | null) => (t: string) => (NO_TIENE.test(plano(t)) ? NADA : f(t));
/** «Pues yo he hecho de todo», «se me fue la luz»: a sentence, not the name of a position. It is asked again instead of kept. */
const ES_FRASE = /^(?:con|desde|since) |^(?:entonces|perdon|sorry|disculpe|ah no|oh|wait|no ponga|quite\w*|pongale|please|great|thanks|gracias|tengo|i have|dont|do not) |\b(?:perdon|sorry)\b|^(?:(?:pues|bueno|ay|mae|diay|vea|mire|fijese(?: que)?|es que|well|so) )*(?:yo|he|me|se|le|no|ya|nunca|jamas|es que|esta|estan|estoy|porque|todavia|ojala|i|we|they|he|she|it|my|never|because)\b(?! (?:chef|dj)\b)|\b(?:he|ha|i|i ve|we) (?:de todo|hecho|done|had|did|got|have)\b|\b(?:me|nos|se me) (?:esta|estan|cayo|fue|dejo)\b/;
/** «Actually leave the barista part out»: what to take out is never something to put (ronda 134). */
const ORDEN_DE_QUITAR = /^(?:(?:actually|mejor|y|ok|no) )*(?:leave\b.*\bout|quite\w*|remove|take\b.*\bout|no (?:lo |la )?ponga)\b/;
/** Laughter, a filler, an order about the paper or a price question is not the name of a position (ronda 134). */
const NO_ES_CARGO = /^(?:(?:ok|bueno|ya|pues|mmm+|em+) )*(?:mm+|em+|ya|listo|nada|idk|asi|that s fine|thats fine|it s fine|fine|no se que mas)$|\b(?:jaja\w*|jeje\w*|haha\w*|bonito)\b|^usted\b|\b(?:ingles|english) (?:nada|cero|none|zero)$|^(?:como |unos |about |around )?\d.*\b(?:anos|years)$|^(?:(?:actually|mejor|y|ok|no|aparte|antes) )*(?:pongal\w*|ponga|quite\w*|leave|dejel\w*|hagal\w*|haga)\b|\b(?:cuanto (?:vale|cuesta|cobran|sale)|how much)\b/;
/** «Leave the barista part out»: the job it names comes off; null = it is not that. */
const quitado = (t: string, d: Datos): Datos | null => {
  if (!ORDEN_DE_QUITAR.test(t)) return null;
  const hay = (Array.isArray(d.trabajos) ? d.trabajos : []) as Fila[], queda = hay.filter((x) => ![x.puesto, x.lugar].some((v) => v && plano(v).length > 3 && t.includes(plano(v))));
  return queda.length < hay.length ? { ...d, trabajos: queda } : null;
};
/** «Yeah», «idk», «sure whatever»: no years are coming, and the question is not repeated (ronda 134). */
const SIN_FECHA = /^(?:yeah|yes|yep|sure|ok(?:ay)?|si|claro|dale|idk|i dont know|dunno|no idea|whatever|ni idea)(?: (?:sure|whatever|then|skills|you said|pues))*$/;
/** «Ok, I did construction», «mejor de bartender», «quiero de mesero»: what goes before the job. */
const RELLENO_DE_CARGO = /^\s*(?:(?:ok|okay|bueno|pues|so|well|mejor|quiero|busco)[,\s]+)+(?:i\s+did\s+)?/i;
const esPuesto = (t: string) => { const x = plano(t).replace(/[^a-z0-9 ]+/g, " ").replace(/\s+/g, " ").trim(); return !ES_FRASE.test(x) && !NO_ES_CARGO.test(x); };
/** «Trabajé en una bananera»: the sentence says no position, but its place counts. */
const DE_TRABAJO = /\b(?:traba[jg]\w*|labor\w*|estuve|estoy|work(?:ed)?|taught|started|weekends|waited|served|cooked|cleaned|drove|managed|atendi\w*|cocin(?:e|aba)|limpi(?:e|aba)|manej(?:e|aba))\b/;
/** «I want to work as a tour guide», «me sirve de mensajero»: what goes before the position. */
const ANTES_DEL_PUESTO = /^\s*(?:yo\s+)?(?:(?:mejor|me\s+(?:sirve|gustar[ií]a)(?:\s+trabajar)?|quisiera|busco|quiero|soy|para|de|como|un|una|puesto|trabajo|trabajar|empleo|i\s+want\s+to\s+(?:work|apply)(?=\s+as\s)|i(?:['’]d|\s+would)\s+like\s+to\s+(?:work|apply)(?=\s+as\s)|i\s+am|i['’]?m|an?|as|for|looking\s+for|job)\s+)+/i;
const valor = (v?: string) => (!v || v === NADA ? "" : v);
/** Skipped at once: the whole row is left out. With a place or what was done, the row goes on without its position. */
const hayPuesto = (d: Datos) => d.puesto !== NADA || (!!valor(txt(d.lugar)) || !!valor(txt(d.funciones)));

/** Los trabajos, ordenados por el modelo si lo hay (cada dato se comprueba contra lo dicho) o por las reglas. */
async function leerTrabajos(texto: string, ctx: ToolContext): Promise<Trabajo[]> {
  const solos = trabajosDichos(texto).flatMap((x) => (!x.puesto || esPuesto(x.puesto) ? [x] : DE_TRABAJO.test(plano(x.puesto)) && x.lugar && esPuesto(x.lugar) ? [{ ...x, puesto: "" }] : []));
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
/** «Para aplicar a guarda de seguridad», «for a call center job»: a position, not the company it goes to. */
const POSTULA = /^(?:aplicar|postular\p{L}*|apply)\s+(?:al?|para|como|for|to|as)\s+(?:(?:el\s+)?puesto\s+de\s+|(?:un|una|an?|the)\s+)?(\p{L}[^,.;\n]{2,60})$/iu, TRABAJO_DE = /^(?:an?\s+|the\s+)?(\p{L}[\p{L} ]{2,40}?)\s+(?:jobs?|position|role)$/iu;
const puestoPedido = (t: string): string => { const x = POSTULA.exec(t)?.[1]; return x && pareceCargo(x) && !empleador(x) ? x : TRABAJO_DE.exec(t)?.[1] ?? ""; };
const DESTINO = /^(?:(?:poder\s+)?(?:mand[aá]r?|envi[aá]r?|llev[aá]r?|present[aá]r?|dej[aá]r?|aplicar|postular\p{L}*|enviarlo|send|apply|give|take|show)\p{L}*\s+(?:(?:it|esto|eso)\s+)?(?:al?|en|to|at)\s+)/iu;
/** «Para Hotel Sol», «para mandarlo al Hotel Barceló»: where it goes, not the position. */
const esDestino = (t: string) => DESTINO.test(t) || empleador(t.replace(/^(?:el|la|los|las|the)\s+/i, "")) && !pareceCargo(t);
export const trabajosDe = (d: Datos): Trabajo[] => (Array.isArray(d.trabajos) ? (d.trabajos as Fila[]) : [])
  .map((f) => ({ puesto: valor(f.puesto), lugar: valor(f.lugar), fechas: valor(f.fechas), funciones: valor(f.funciones) })).filter((t) => t.puesto || t.lugar || t.funciones).slice(0, 12);
export const estudiosDe = (d: Datos): CvEntry[] => (Array.isArray(d.estudios) ? (d.estudios as Fila[]) : []).flatMap(comoEntrada).slice(0, 12);
/** Studies said in one piece, in their parts. */
const estudiosEn = (t: string): Fila[] => estudiosDichos(t.replace(/^\s*(?:tengo|saqu[eé]|termin[eé]|i have|i finished)\s+/i, ""), new Date().getFullYear());

export const CAMPOS_DE_CUENTA: Record<"nombre" | "correo" | "telefono", Campo> = {
  nombre: {
    clave: "nombre", tipo: "texto", max: 80, conSesion: true, extraer: false, etiqueta: dicho("Nombre", "Name"),
    pregunta: dicho("¿Cuál es su nombre completo?", "What is your full name?"),
    deLaCuenta: async (ctx) => (await servidorDeDocumentos.cuenta(ctx))?.nombre || null,
    leer: (t) => mayuscula(una(sinGritar(sinPunto(t.replace(/^\s*(?:me llamo|soy|mi nombre es|my name is|i am|i'm)\s+/i, ""))), 80)),
    validar: (v) => (/\p{L}{2}/u.test(txt(v)) ? null : dicho("Escriba su nombre completo.", "Write your full name.")),
  },
  correo: { clave: "correo", tipo: "correo", obligatorio: false, conSesion: true, sinModelo: true, extraer: false, etiqueta: dicho("Correo", "Email"), pregunta: dicho("¿Qué correo pongo?", "Which email should I use?"), deLaCuenta: async (ctx) => (await servidorDeDocumentos.cuenta(ctx))?.correo || null },
  telefono: { clave: "telefono", tipo: "telefono", obligatorio: false, conSesion: true, sinModelo: true, extraer: false, etiqueta: dicho("Teléfono", "Phone"), pregunta: dicho("¿Qué teléfono pongo?", "Which phone number should I use?"), deLaCuenta: async (ctx) => (await servidorDeDocumentos.cuenta(ctx))?.telefono || null },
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
  // «Ah mi nombre Rosa Chacon»: with no «es», and after a filler.
  const t = plano(t0), dicho = t0.replace(/^\s*(?:ah|eh|oh),?\s+/i, ""), n = nombrePropio(dicho) || /^(?:mi nombre|me llamo)\s+(\p{Lu}\p{L}+(?:\s+\p{Lu}\p{L}+){0,3})[.!]?$/u.exec(dicho.trim())?.[1];
  if (n) return clave === "nombre" ? null : { ...d, nombre: n };
  // «B1… no, b3» where a job was asked: the licence, the last one said.
  const licencias = /^(?:(?:la|una|licencia|de|tengo|no|y|,)\s*)*[abcde] ?[1-4](?:(?:\s|,|no|y|o|la)+[abcde] ?[1-4])*$/.test(t.replace(/\./g, " ").replace(/\s+/g, " ").trim()) ? t.match(/[abcde] ?[1-4]/g) : null;
  if (licencias && !clave.startsWith("habilidades")) return { ...d, habilidades: [...new Set([...lista(d.habilidades), `Licencia ${(/\bno\b/.test(t) ? licencias.slice(-1) : licencias).join(", ").replace(/ /g, "").toUpperCase()}`])].slice(0, 10) };
  // «Randall» where a job was asked: a first name alone is who they are, not a position (ronda 134).
  const palabras = t0.trim().split(/\s+/);
  if (!d.nombre && clave.startsWith("trabajos") && palabras.length <= 3 && palabras.every((x) => /^\p{Lu}\p{L}+$/u.test(x)) && esDePila(plano(palabras[0]))) return { ...d, nombre: t0.trim() };
  const vive = /^\s*(?:yo\s+)?(?:vivo|soy|resido|i live|i'm from|i am from)\s+(?:en|de|in)?\s*(\p{L}[\p{L}\s,.]{2,60})$/iu.exec(t0)?.[1];
  if (vive && /^\s*(?:yo\s+)?(?:vivo|resido|i live)/i.test(t0)) return { ...d, ubicacion: mayuscula(sinPunto(vive)) };
  // A phone number, whatever was asked; «2019 2022» are years.
  const fono = /(?:^|\D)(?:\+?506[\s-]?)?([2-8]\d{3})[\s-]?(\d{4})(?!\d)/.exec(t0);
  if (fono && clave !== "telefono" && t.split(" ").length <= 8 && (/\b(?:tel\w*|cel\w*|numero|whats\w*|phone|number)\b/.test(t) || !/\p{L}/u.test(t0) && !/^(?:19|20)/.test(fono[1]))) return { ...d, telefono: fono[1] + fono[2] };
  // «No estudié más que la escuela» while the jobs are asked.
  const hasta = /^\s*(?:yo\s+)?(?:no\s+estudi[eé]\s+m[aá]s\s+que|s[oó]lo\s+(?:estudi[eé]|tengo|llegu[eé]\s+(?:a|hasta))|estudi[eé]\s+hasta|i\s+only\s+(?:finished|have|studied))\s+(.{3,80})$/iu.exec(t0)?.[1];
  if (hasta && ES_ESTUDIO.test(plano(hasta))) return { ...d, estudios: [...((Array.isArray(d.estudios) ? d.estudios : []) as Fila[]), { estudio: bienEscrito(hasta.replace(/^(?:la|el|the)\s+/i, "")), lugar: NADA, fechas: NADA, leido: "1" }].slice(0, 12) };
  if (!clave.startsWith("estudios") && t.split(" ").length <= 9 && ES_ESTUDIO.test(t)) {
    const hay = (Array.isArray(d.estudios) ? d.estudios : []) as Fila[];
    const suyos = estudiosEn(t0); if (suyos.length) return { ...d, estudios: [...hay, ...suyos].slice(0, 12) };
  }
  if (clave === "puesto" && HISTORIA.test(t0)) {
    const suyos = trabajosDichos(t0).filter((x) => x.puesto);
    if (suyos.length) return { ...d, trabajos: [...((Array.isArray(d.trabajos) ? d.trabajos : []) as Fila[]), ...suyos.map(aFila)].slice(0, 12) };
  }
  // «Before that barista in Portland 1 year»: another job, whatever was asked.
  const previo = /^\s*(?:y\s+|and\s+)?(?:antes(?:\s+de\s+(?:eso|esto))?|before\s+that)[,\s]+(?:(?:fui|trabaj[eé]\s+(?:de|como)|i\s+was(?:\s+an?)?|i\s+worked\s+as(?:\s+an?)?)\s+)?(.{4,160})$/i.exec(t0)?.[1];
  if (previo) {
    const suyos = trabajosDichos(previo).filter((x) => x.puesto);
    if (suyos.length) return { ...d, trabajos: [...((Array.isArray(d.trabajos) ? d.trabajos : []) as Fila[]), ...suyos.map(aFila)].slice(0, 12) };
  }
  // «Español», «manejo mezcladora y sé leer planos» where something else was asked.
  const partes = listaDicha(t0, 6);
  if (clave !== "idiomas" && clave !== "habilidades" && t.split(" ").length <= 9 && partes.length && partes.every((x) => IDIOMA.test(plano(x).replace(/^(?:hablo|i speak) /, "")) && !/\b(?:nada|cero|none|zero)$/.test(plano(x)))) return { ...d, idiomas: [...new Set([...lista(d.idiomas), ...partes.map((x) => mayuscula(x.replace(/^\s*(?:hablo|i speak)\s+/i, "")))])].slice(0, 6) };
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
  porDefecto: (d, ctx) => trabajosDe(d).find((x) => x.puesto)?.puesto || (trabajosDe(d).length || estudiosDe(d).length ? di(ctx, "Disponible para distintos puestos", "Open to different positions") : null), etiqueta: dicho("Puesto u oficio", "Position or trade"),
  ayuda: dicho("Ponga el trabajo que quiere conseguir o el que sabe hacer, por ejemplo: cajera, chofer o secretaria.", "Put the job you want or the one you know how to do, for example: cashier, driver or secretary."),
  pregunta: dicho("¿Qué puesto busca o a qué se dedica?", "What position are you looking for, or what do you do?"),
  noEntendi: dicho("Dígame el puesto, por ejemplo: cajera.", "Tell me the position, for example: cashier."),
  // «Brandon Hill, bartender»: only what comes after the name.
  leer: (t) => { const x = (nombreYResto(t)?.resto ?? t).replace(RELLENO_DE_CARGO, "").replace(ANTES_DEL_PUESTO, ""); return esPuesto(x) && !/^\s*\d/.test(x) && !SOLO_SI.test(plano(x)) ? cargoSinGritar(mayuscula(una(sinPunto(x), 120))) : null; },
  extraer: (t) => { const m = /^(?:de|para(?: el puesto de| un puesto de| trabajar (?:de|como))?|como|as(?: an?)?|for(?: an?)?)\s+([^,.;\n]{3,60})/i.exec(t.replace(PEDIDO, "")); const soy = PEDIDO.test(t) ? SOY.exec(t.replace(PEDIDO, ""))?.[1] : null; if (soy) return cargoSinGritar(mayuscula(sinPunto(soy))); const pedido = PEDIDO.test(t) && m ? puestoPedido(sinPunto(m[1])) : ""; if (pedido && !/^(?:my|new|next|a|good|first|un|mi)$/i.test(pedido)) return cargoSinGritar(mayuscula(pedido)); return PEDIDO.test(t) && m && !/^(?:mi|un trabajo|una empresa|mí|my|work|jobs?|me)\b/i.test(m[1]) && !esDestino(m[1]) ? cargoSinGritar(mayuscula(sinPunto(m[1]))) : null; },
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
    // «De 2021 a 2022» where the position was asked: the dates.
    const p = periodoEn(t); if (f.lugar && !f.puesto && !f.fechas && p.fechas && !/\p{L}{3}/u.test(p.resto)) return { ...f, fechas: p.fechas };
    const r = t.length > 18 ? trabajosDichos(t) : []; return r.length === 1 && r[0].lugar && r[0].fechas ? { ...f, ...aFila({ ...r[0], puesto: r[0].puesto || f.puesto || "", funciones: r[0].funciones || f.funciones || NADA }) } : null; },
  campos: [
    {
      clave: "puesto", tipo: "texto", max: 160, etiqueta: dicho("Trabajo", "Job"),
      pregunta: (f) => (f.lugar || f.funciones ? dicho("¿Qué puesto tenía ahí? Por ejemplo: cajera.", "What was your position there? For example: cashier.") : dicho("Cuénteme de un trabajo que ha tenido: el puesto, el lugar, los años y qué hacía. Por ejemplo: cajera en un supermercado de 2019 a 2022, atendía clientes.", "Tell me about a job you have had: the position, the place, the years and what you did. For example: cashier at a supermarket from 2019 to 2022, served customers.")),
      // Omitido, la fila queda vacía: no se pregunta nada más de ella ni sale en el currículum.
      sugerencias: OMITIR, noEntendi: dicho("Dígame solo el puesto, por ejemplo: cajera.", "Tell me just the position, for example: cashier."), leer: oNada((t) => esPuesto(t) && !SOLO_SI.test(plano(t)) ? cargoSinGritar(mayuscula(una(sinPunto(t.replace(RELLENO_DE_CARGO, "").replace(/^\s*(?:(?:de|como|as)\s+)(?:una?\s+|an?\s+)?/i, "")), 160))) : null),
    },
    { clave: "lugar", aplica: hayPuesto, tipo: "texto", max: 160, etiqueta: dicho("Lugar", "Place"), pregunta: dicho("¿En qué lugar o empresa fue?", "Where was it?"), sugerencias: [dicho("Por cuenta propia", "Self-employed"), ...OMITIR], leer: oNada((t) => mayuscula(una(sinPunto(t.replace(/^\s*(?:(?:eso\s+)?(?:fue|era|estuve|trabaj[eé]|it\s+was|i\s+worked)\s+)?(?:en|at|in)\s+/i, "")), 160))) },
    { clave: "fechas", aplica: hayPuesto, tipo: "texto", max: 60, etiqueta: dicho("Años", "Years"), pregunta: dicho("¿De qué año a qué año? Por ejemplo: 2019 a 2022, o desde 2023.", "From what year to what year? For example: 2019 to 2022, or since 2023."), sugerencias: OMITIR, leer: (t, ctx) => (NO_TIENE.test(plano(t)) ? NADA : periodoDicho(t, anio(ctx), true).fechas || (noRecuerdaFecha(t) || SIN_FECHA.test(plano(t)) ? NADA : "?")), validar: (v) => (txt(v) === "?" ? dicho("Escríbalo así: 2019 a 2022. Si no recuerda, toque Omitir.", "Write it like this: 2019 to 2022. If you don't remember, tap Skip.") : null), mostrar: (v) => txt(v) },
    { clave: "funciones", aplica: hayPuesto, tipo: "texto", max: 900, etiqueta: dicho("Qué hacía", "What you did"), pregunta: dicho("¿Qué hacía ahí? Dos o tres cosas bastan.", "What did you do there? Two or three things are enough."), sugerencias: OMITIR, leer: oNada((t) => mayuscula(t.trim().slice(0, 900))) },
  ],
  seguro: (t, f, ctx) => {
    if (f.fechas || !f.lugar && !f.puesto || /\?\s*$/.test(t) || (!f.puesto || !f.lugar)) return null;
    const p = periodoDicho(t, anio(ctx), true); if (!p.fechas && noRecuerdaFecha(t) && plano(t).split(" ").length <= 12) return { ...f, fechas: NADA };
    return p.fechas && !/\p{L}{3}/u.test(p.resto.replace(/\b(?:desde|del|hasta|como|trabaj[eé]|estuve|fue|from|since|until|was|about|a[ñn]os?|years?|por|for|ah[ií]|there|mas o menos|m[aá]s)\b/giu, " ")) ? { ...f, fechas: p.fechas } : null;
  },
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
  extraer: (t, ctx) => { const x = datosDe(t, /^(?:saqu|estudi|me gradu|i (?:studied|graduated))/i).flatMap((y) => estudiosDichos(y, anio(ctx), ctx.locale === "en")); return x.length ? x : null; },
  pregunta: dicho("¿Qué estudió?", "What did you study?"), otra: dicho("¿Agrega otro estudio o curso?", "Do you want to add another study or course?"),
  leer: (t, ctx) => { if (NO_TIENE.test(plano(t)) || ORDEN_DE_QUITAR.test(plano(t)) || /^(?:usted\b|pongal)/.test(plano(t)) || /\?\s*$/.test(t)) return null; const l = estudiosDichos(t, anio(ctx), ctx.locale === "en"); return l.length ? l : null; },
  sigue: (l) => l.some(incompleta),
  filaEntera: (t, f, ctx) => contestaEstudio(t, f, anio(ctx), ctx.locale === "en"),
  seguro: (t, f, ctx) => contestaEstudio(t, f, anio(ctx), ctx.locale === "en", true),
  campos: [
    { clave: "estudio", tipo: "texto", max: 600, sugerencias: OMITIR, etiqueta: dicho("Estudio", "Study"), pregunta: preguntaDeTitulo as never, leer: (t, ctx) => (NO_TIENE.test(plano(t)) ? NADA : bienEscrito(t.trim().slice(0, 600), ctx.locale === "en")) },
    { clave: "lugar", aplica: (f) => pideLugar(f as Fila), tipo: "texto", max: 160, etiqueta: dicho("Lugar", "Place"), pregunta: (f) => preguntaDeLugar(f as Fila), sugerencias: (f) => [...chipsDeLugar(f as Fila), ...OMITIR], leer: (t) => (NO_TIENE.test(plano(t)) ? NADA : institucion(t, true)?.nombre ?? nombreDeLugar(una(t.replace(/^\s*(?:en|at|in)\s+(?:(?:el|la|the)\s+)?/i, ""), 160))) },
    { clave: "fechas", aplica: (f) => pideFechas(f as Fila), tipo: "texto", max: 60, etiqueta: dicho("Años", "Years"), pregunta: preguntaDeFechas, sugerencias: [dicho("Todavía estudio", "Still studying"), ...OMITIR], leer: (t, ctx) => (NO_TIENE.test(plano(t)) ? NADA : sinHasta(periodoDicho(t, anio(ctx), true).fechas) || (noRecuerdaFecha(t) || SIN_FECHA.test(plano(t)) ? NADA : "?")), validar: (v) => (txt(v) === "?" ? dicho("Escríbalo así: 2015 a 2019. Si no recuerda, toque Omitir.", "Write it like this: 2015 to 2019. If you don't remember, tap Skip.") : null) },
  ],
  mostrar: (_v, ctx, d) => estudiosDe(d).map((e) => [e.title, e.organization].filter(Boolean).join(", ") + (e.period ? ` (${periodoVisible(e.period, ctx.locale === "en")})` : "")).join("\n"),
};
const habilidades = (falta: boolean): Campo => ({
  clave: "habilidades", tipo: "lista", obligatorio: falta, max: 80,
  extraer: (t) => { const x = datosDe(t, /^(?:s[eé]|manejo|i know)\s/i).flatMap((s) => listaDicha(s)); return x.length ? x : null; },
  // «Español nativo, inglés básico» answers the next question.
  desvio: (t) => { const x = listaDicha(t, 6); return x.length && x.every((i) => IDIOMA.test(plano(i))) ? { datos: { idiomas: x } } : null; },
  etiqueta: dicho("Habilidades", "Skills"),
  pregunta: dicho("¿Qué sabe hacer bien? Escríbalo separado por comas, por ejemplo: servicio al cliente, Excel, licencia B1.", "What are you good at? Separate with commas, for example: customer service, Excel, driver's license."),
  // «Can you take out the bank part?»: asked of the document, not something they can do.
  leer: (t) => { if (/\?/.test(t) || /^(?:can|could|would|please|puede|podria|quite|quiteme|saque|borre|elimine|take out|remove|delete)\b|^(?:dale|dele|va|sale)$/.test(plano(sinPunto(t)))) return null; const l = listaDicha(t).filter((x) => !esDatoPersonal(x)).map(cualidad); return l.length ? l : null; },
});
const idiomas: Campo = {
  clave: "idiomas", tipo: "lista", obligatorio: false, max: 80, extraer: false, etiqueta: dicho("Idiomas", "Languages"),
  pregunta: dicho("¿Qué idiomas habla y en qué nivel?", "Which languages do you speak, and at what level?"),
  sugerencias: [dicho("Español nativo", "Native English"), dicho("Español nativo, inglés básico", "Native English, basic Spanish"), dicho("Español nativo, inglés avanzado", "Native English, advanced Spanish")],
  // Something else said here is not a language.
  leer: (t) => { const x = listaDicha(t, 6).flatMap(idiomaConNivel); return x.length ? x : null; },
};
/** Languages said without a level. The one of the conversation is not asked. */
const TIENE_NIVEL = /\(|\d|\b(?:nativ\w*|native|matern\w*|mother|basic\w*|intermedi\w*|avanzad\w*|advanced|fluid\w*|fluent\w*|beginner|conversa\w*|bilingu\w*|nivel|level|poc[oa]|poquito|algo|little|some|bien|good|well|muy|very|regular|perfect\w*|profes\w*|escrit\w*|leid\w*|reading|written|b[12]|c[12]|a[12]|toeic)\b/;
const sinNivel = (d: Datos, ctx: ToolContext) => lista(d.idiomas).filter((x) => !TIENE_NIVEL.test(plano(x)) && !{ en: /^english\b/, es: /^(?:espanol|castellano)\b/ }[ctx.locale].test(plano(x)) && !/^(?:espanol|spanish)\b/.test(plano(x)));
const junto = (l: string[], en: boolean) => (l.length > 1 ? `${l.slice(0, -1).join(", ")} ${en ? "and" : "y"} ${l.at(-1)}` : l[0] ?? "");
const NIVEL = /\b(?:nativo|nativa|native|lengua materna|mother tongue|basic[oa]?|principiante|beginner|intermedi[oa]|intermediate|avanzad[oa]|advanced|fluido|fluida|fluent|bilingue|bilingual|conversacional|conversational|(?:un )?(?:poco|poquito)|a little|(?:muy )?bien|very well|regular|[abc][12])(?: (?:alto|bajo|high|low))?\b/;
const nivel: Campo = {
  clave: "nivel", tipo: "texto", obligatorio: false, extraer: false, sinModelo: true, max: 80, etiqueta: dicho("Nivel de idioma", "Language level"), mostrar: () => "",
  aplica: (d, ctx) => sinNivel(d, ctx).length > 0,
  pregunta: (d, ctx) => { const l = sinNivel(d, ctx); return dicho(`¿Qué nivel tiene de ${junto(l.map((x) => x.toLowerCase()), false)}?`, `What is your level of ${junto(l, true)}?`); },
  sugerencias: [dicho("Básico", "Basic"), dicho("Intermedio", "Intermediate"), dicho("Avanzado", "Advanced")],
  noEntendi: dicho("Dígame si es básico, intermedio o avanzado.", "Tell me if it is basic, intermediate or advanced."),
  leer: () => null,
  desvio: (t, ctx, d) => {
    const faltan = sinNivel(d, ctx), partes_ = t.split(/[,;.\n]|\s(?:y|and)\s/i), pone = new Map<string, string>();
    for (const l of faltan) { const k = plano(IDIOMA_DICHO.exec(plano(l))?.[0] ?? l), suya = partes_.find((x) => plano(x).includes(k)) ?? (partes_.some((x) => IDIOMA_DICHO.test(plano(x))) ? "" : t), n = NIVEL.exec(plano(suya))?.[0]; if (n) pone.set(l, bienDeNivel(n)); }
    return pone.size ? { datos: { idiomas: lista(d.idiomas).map((x) => (pone.has(x) ? `${x} (${pone.get(x)})` : x)) } } : null;
  },
};
const bienDeNivel = (n: string) => (/^[abc][12]/.test(n) ? n.toUpperCase() : n.replace(/\bbasic(?=[oa]$)/, "básic").replace("bilingue", "bilingüe"));
const plantilla: Campo = {
  clave: "plantilla", tipo: "opcion", obligatorio: false, callado: true, extraer: false, etiqueta: dicho("Diseño", "Design"),
  pregunta: dicho("¿Qué diseño prefiere? Si no sabe cuál, Clásica sirve para todo.", "Which design do you prefer? If you are not sure, Classic works for everything."),
  opciones: PLANTILLAS.map((p) => ({ id: p.id, es: p.nombre.es, en: p.nombre.en })),
};
/** Written like a name and like a position («Javier Rivera», «Yoga Teacher»): it is asked, and the answer is read by the rules. */
const nombreDudoso: Campo = { clave: "nombre_dudoso", tipo: "texto", generado: true, extraer: false, max: 80, etiqueta: dicho("", ""), pregunta: dicho("", ""), mostrar: () => "" };
const esNombre: Campo = {
  clave: "es_nombre", tipo: "texto", obligatorio: false, extraer: false, max: 80, etiqueta: dicho("Nombre o puesto", "Name or position"), aplica: (d) => !!d.nombre_dudoso, leer: () => null, mostrar: () => "",
  pregunta: (d) => dicho(`"${txt(d.nombre_dudoso)}": ¿es su nombre o el puesto que busca?`, `"${txt(d.nombre_dudoso)}": is it your name or the position you are looking for?`),
  sugerencias: [dicho("Es mi nombre", "It is my name"), dicho("Es el puesto", "It is the position")], noEntendi: dicho("Dígame si es su nombre o el puesto.", "Tell me if it is your name or the position."),
};
/** Something short at «¿tuvo otro trabajo?» that is not clearly a job. */
const suelto: Campo = { ...nombreDudoso, clave: "suelto", max: 160 };
const sueltoEs: Campo = {
  clave: "suelto_es", tipo: "texto", obligatorio: false, extraer: false, max: 160, etiqueta: dicho("Trabajo o funciones", "Job or duties"), aplica: (d) => !!d.suelto && trabajosDe(d).length > 0, leer: () => null, mostrar: () => "",
  pregunta: (d) => { const t = trabajosDe(d).at(-1), de = t?.lugar || t?.puesto || ""; return dicho(`"${txt(d.suelto)}": ¿es otro trabajo o lo que hacía en ${de}?`, `"${txt(d.suelto)}": is it another job or what you did at ${de}?`); },
  sugerencias: [dicho("Otro trabajo", "Another job"), dicho("Lo que hacía ahí", "What I did there")], noEntendi: dicho("Dígame si es otro trabajo o lo que hacía ahí.", "Tell me if it is another job or what you did there."),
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
const conContacto = (c: Campo): Campo => ({ ...c, aplica: (d) => !txt(d.sin_contacto).split(",").includes(c.clave) });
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

const DE_CUENTA_PROPIA = /^(?:por cuenta propia|self-employed)$/i;
/** The same résumé with every text through `f`; the names of places and institutions stay as they are. */
export function cvEnIdioma(cv: CvDocumento, a: Idioma, f: (s: string) => string): CvDocumento {
  const lugar = (o: string) => (DE_CUENTA_PROPIA.test(o) ? (a === "en" ? "Self-employed" : "Por cuenta propia") : /^(?:una?|unos|unas|el|la|los|las|mi|varios|varias|an?|the|my|several)\s+\p{Ll}/iu.test(o) ? f(o) : o);
  return {
    ...cv, idioma: a, titular: f(cv.titular), resumen: f(cv.resumen), habilidades: cv.habilidades.map(f), idiomas: cv.idiomas.map(f),
    experiencia: cv.experiencia.map((e) => ({ ...e, title: f(e.title), organization: lugar(e.organization), period: periodoEnIdioma(e.period, a), description: e.description.split("\n").map((l) => { const [, g, x] = /^(\s*(?:- )?)([\s\S]*)$/.exec(l)!; return `${g}${x && f(x)}`; }).join("\n") })),
    // With no degree told, the title is the institution.
    educacion: cv.educacion.map((e) => ({ ...e, title: !e.organization && institucion(e.title) ? e.title : f(e.title), period: periodoEnIdioma(e.period, a) })),
  };
}
const desdeDe = (d: Datos, ctx: ToolContext): Idioma => (d.lengua === "en" || d.lengua === "es" ? d.lengua : ctx.locale);
const piezasDeCv = (d: Datos, desde: Idioma, a: Idioma) => piezasDe((f) => cvEnIdioma(cvDe(d, desde), a, f));
const soloSuyo = (p: { system: string; user: string }, en: boolean) => ({ ...p, user: `${p.user}\n\n${en ? '"resumen": two natural sentences in the first person ("I worked", "I have"), only with facts above and in the same words. What they still do goes in the present. No quality, skill or experience that is not written there.' : '"resumen": dos oraciones naturales en primera persona ("Trabajé", "Tengo"), solo con los hechos de arriba y con esas mismas palabras. Lo que hace ahora va en presente. Ninguna cualidad, habilidad ni experiencia que no esté escrita ahí.'}` });
/** «No, es la Latina» with the summary in view: the institution of the study it can be about. */
export function otraInstitucion(texto: string, d: Datos): Datos | null {
  const l = (Array.isArray(d.estudios) ? d.estudios : []) as Fila[], t = plano(texto).replace(/[^a-z0-9 ]+/g, " ").replace(/\s+/g, " ").trim();
  if (!l.length || t.split(" ").length > 14 || !/^(?:(?:no|perdon|mejor|en realidad|disculpe|sorry|actually|wait|espere) )+|\b(?:es|era|fue|it was|is|cambi\w*|corrij\w*|change) /.test(t) || /\b(?:trabaj\w*|work\w*|agreg\w*|tambien|also|add)\b/.test(t)) return null;
  const h = institucion(texto.replace(/^\s*(?:(?:no|perd[oó]n|mejor|en realidad|disculpe|sorry|actually|wait|espere|es|era|fue|it was|it's)[\s,]+)+/i, ""), true); if (!h?.nombre) return null;
  // «La Latina, no la ULACIT»: the one denied is the one that changes.
  const raiz = (x: string) => new Set((plano(x).match(/[a-z]{4,}/g) ?? []).filter((w) => !/^(?:universidad|costa|rica|estudi\w*|para|como)$/.test(w))), dichas = raiz(texto), candidatas = l.flatMap((f, i) => (f.lugar !== h.nombre ? [i] : [])), nombradas = candidatas.filter((i) => [...raiz(`${l[i].estudio ?? ""} ${l[i].lugar ?? ""}`)].some((w) => dichas.has(w)));
  const deU = candidatas.filter((i) => /universidad|\(/i.test(l[i].lugar ?? "")), cual = nombradas.length === 1 ? nombradas[0] : candidatas.length === 1 && l.length === 1 ? candidatas[0] : deU.length === 1 ? deU[0] : -1;
  if (cual < 0) return null;
  return { ...d, estudios: l.map((f, i) => { if (i !== cual) return f; const { cuales: _, ...x } = f; void _; return { ...x, lugar: h.nombre!, leido: "1" }; }) };
}
/** What was there for what they say now, wherever it is: one place, or everywhere the same whole value is. null = it is not in the résumé. */
export function cambiarPor(d: Datos, era: string, es: string): Datos | null {
  type Sitio = { valor: string; pon: (x: Datos, v: string) => Datos };
  const sitios: Sitio[] = ["puesto", "nombre", "ubicacion"].filter((k) => txt(d[k])).map((k) => ({ valor: txt(d[k]), pon: (x, v) => ({ ...x, [k]: v }) }));
  for (const k of ["trabajos", "estudios"]) for (const [i, f] of ((Array.isArray(d[k]) ? d[k] : []) as Fila[]).entries()) {
    if (f.fechas) { const v = otraFecha(f.fechas, era, es); if (v) return { ...d, [k]: (d[k] as Fila[]).map((y, n) => (n === i ? { ...y, fechas: v } : y)) }; }
    for (const p of ["puesto", "estudio", "lugar", "funciones"]) if (valor(f[p])) sitios.push({ valor: f[p], pon: (x, v) => ({ ...x, [k]: (x[k] as Fila[]).map((y, n) => (n === i ? { ...y, [p]: v } : y)) }) });
  }
  for (const k of ["habilidades", "idiomas"]) for (const [i, v0] of lista(d[k]).entries()) sitios.push({ valor: v0, pon: (x, v) => ({ ...x, [k]: lista(x[k]).map((y, n) => (n === i ? v : y)) }) });
  const enteros = sitios.filter((s) => plano(s.valor) === plano(era)), con = enteros.length ? enteros : sitios.filter((s) => reemplazo(s.valor, era, es) !== null);
  return con.length && (enteros.length || con.length === 1) && /\p{L}/u.test(era) ? con.reduce((x, s) => s.pon(x, reemplazo(s.valor, era, sinPunto(es))!), d) : null;
}
export async function corregirCv(texto: string, d: Datos, ctx: ToolContext): Promise<Datos | null> {
  const t = plano(texto), trabajo = (Array.isArray(d.trabajos) ? d.trabajos : []) as Fila[], estudio = (Array.isArray(d.estudios) ? d.estudios : []) as Fila[];
  // «Póngalo bonito» is about the look. «Leave the barista part out» takes that job off (ronda 134).
  if (/\b(?:bonit[oa]|que (?:no )?se (?:vea|oiga|lea)|make it (?:look|sound))\b/.test(t)) return null;
  const sinEse = quitado(t, d); if (sinEse) return sinEse;
  const mas = /^(?:y )?(?:agreg|sum|anad|inclu|pong|add|also|include)\w*\s/.test(t) || /^(?:tambien|also)\b/.test(t);
  const resto = sinPunto(texto.replace(/^\s*(?:y\s+)?(?:(?:agreg|sum|a[ñn]ad|inclu|pong)\w*|add|also|include|tambi[eé]n)\s+(?:tambi[eé]n\s+)?(?:que\s+|that\s+)?/i, "").replace(/^(?:(?:otro|otra|un|una|el|la|mi|another|an?|the|my)\s+)?(?:trabajo|experiencia|estudio|curso|habilidad(?:es)?|idiomas?|job|experience|study|skills?|languages?)\s*(?:de|como|:|as)?\s*/i, ""));
  if (mas && resto) {
    if (/\b(idioma|language|ingles|espanol|frances|portugues|italiano|aleman|mandarin|lesco|english|spanish|french|portuguese|german)\b/.test(t)) return { ...d, idiomas: [...lista(d.idiomas), ...listaDicha(resto)].slice(0, 6) };
    if (/\b(estudi\w*|curse|curso|bachiller\w*|tecnico|universidad|colegio|titulo|diploma|stud\w*|course|degree|school)\b/.test(t)) return { ...d, estudios: [...estudio, ...estudiosDichos(resto, anio(ctx), ctx.locale === "en")].slice(0, 12) };
    const j = trabajoDicho(resto);
    if (/\b(trabaj\w*|experiencia|worked|job|experience|fui)\b/.test(t) || (j.lugar && j.fechas)) return { ...d, trabajos: [...trabajo, ...(await leerTrabajos(resto, ctx)).map(aFila)].slice(0, 12) };
    return { ...d, habilidades: [...new Set([...lista(d.habilidades), ...listaDicha(resto)])].slice(0, 10) };
  }
  if (/^(?:por favor )?(?:quit|elimin|borr|saqu|remov|delet)\w*/.test(t)) {
    const claves = (x: string) => plano(x).match(/[a-z0-9]{3,}/g) ?? [], dichas = new Set(claves(texto)), puntos = (x: string) => new Set(claves(x).filter((w) => dichas.has(w) && !/^(trabajo|estudio|como|para|job|the|quite|del|los|las)$/.test(w))).size;
    // «Quite Bar Sunset» between two bars: the one that has more of those words, and only if it is one.
    const sin = <T,>(l: T[], f: (x: T) => string) => { const p = l.map((x) => puntos(f(x))), max = Math.max(0, ...p); return max && p.filter((n) => n === max).length === 1 ? l.filter((_, i) => p[i] !== max) : null; };
    const j = sin(trabajosDe(d), (x) => `${x.puesto} ${x.lugar}`); if (j) return { ...d, trabajos: j.map(aFila) };
    const e = sin(estudio, (x) => `${x.estudio ?? ""} ${x.lugar ?? ""}`); if (e) return { ...d, estudios: e };
    const h = sin(lista(d.habilidades), (x) => x); if (h) return { ...d, habilidades: h };
    const i = sin(lista(d.idiomas), (x) => x); if (i) return { ...d, idiomas: i };
    return null;
  }
  const vez = enVezDe(texto), cambiado = vez && cambiarPor(d, vez.era, vez.es); if (cambiado) return cambiado;
  const otro = otraInstitucion(texto, d); if (otro) return otro;
  // Las fechas de un trabajo, dichas aparte: «en Walmart fue de 2018 a 2022».
  const { fechas } = periodoEn(texto);
  if (fechas && /(?:19|20)\d\d/.test(fechas)) {
    const hay = trabajosDe(d), i = hay.length === 1 && !estudio.length ? 0 : hay.findIndex((x) => (plano(`${x.puesto} ${x.lugar}`).match(/[a-z]{4,}/g) ?? []).some((w) => t.includes(w)));
    if (i >= 0) return { ...d, trabajos: hay.map((x, k) => aFila(k === i ? { ...x, fechas: juntarFechas(x.fechas, fechas) } : x)) };
  }
  const diseno = PLANTILLAS.find((p) => new RegExp(`\\b(?:${plano(p.nombre.es)}|${plano(p.nombre.en)})\\b`).test(t));
  return diseno && /\b(diseno|plantilla|design|template|estilo|style)\b/.test(t) ? { ...d, plantilla: diseno.id } : null;
}

/** The presentation, in the language they told it in. */
async function escribirResumen(d: Datos, ctx: ToolContext): Promise<Datos> {
  const hechos = relato(d), marca = marcaDe(d, ctx);
  if (txt(d.resumen) && d.base === marca) return d;
  const en = ctx.locale === "en", simple = resumenSimple(d, en);
  // The position they want is not among the facts, so it cannot come back as experience. Without a job told, the plain text: what they are looking for.
  const r = ctx.ia && trabajosDe(d).length && hechos.length >= MIN_RELATO ? await ctx.ia(soloSuyo(promptCrear(hechos, ctx.locale), en), 1200, (j) => validarCrear(j, hechos, ctx.locale)).catch(() => null) : null;
  const [propio] = r?.resumen ? await sostener([r.resumen], (x) => valeEnResumen(x, hechos, txt(d.dichos) || hechos), hechos, ctx) : [""];
  // What was left may say less than the plain one.
  const texto = una(propio && propio.length >= Math.min(simple.length, (r?.resumen ?? "").length * 0.6) ? propio : simple, 600);
  // «Estudio Turismo» with nobody saying they still study: when it was is not known, so it is told as past.
  const alDia = estudiosDe(d).some((e) => /present|actual/i.test(e.period)) ? texto : texto.replace(/(?<=^|[.,;] |\by )(e)studio(?= (?!de\b)\p{L})/giu, (_x, e: string) => `${e}studié`).replace(/\bI (?:am studying|study)\b/g, "I studied");
  return alDia ? { ...d, resumen: conExperiencia(alDia, mensajesDe(txt(d.charla)), en), base: marca } : d;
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
  empieza: /\b(hacer|haga(me)?|haz|crear|cree(me)?|armar|arme(me)?|preparar|prepare(me)?|redactar|redacte(me)?|escribir|generar|quiero|necesito|ocupo|make|create|write|build|prepare|need|want)( me)?( a| an| un| el| la| mi| my| his| her| otro| nuevo| new){0,2} (curriculum|curriculo|cv|hoja de vida|resume)\b|^(mi |un |my )?(curriculum|curriculo|cv|hoja de vida|resume)$/,
  documento: { campo: "documento", esSuyo: (id, ctx) => suyo("cv", id, ctx) },
  campos: (d) => [campoDocumento, campoIdioma, campoLengua, campoTraduccion, campoCharla, campoSinLeer, campoDichos, campoSinContacto, campoCorrige, campoCorreccion, nombreDudoso, esNombre, puesto, suelto, sueltoEs, trabajos, estudios, habilidades(!trabajosDe(d).length && !estudiosDe(d).length), idiomas, nivel, ubicacion, CAMPOS_DE_CUENTA.nombre, conContacto(CAMPOS_DE_CUENTA.telefono), conContacto(CAMPOS_DE_CUENTA.correo), plantilla, resumen, campoBase],
  corregir: corregirCv,
  entero: (t, donde, ctx0) => { const ctx = enLengua(ctx0, lenguaDe(donde.datos, ctx0, t)); return cvEntero(t, donde, ctx, { hechos: relato, simple: (d) => resumenSimple(d, ctx.locale === "en"), marca: (d) => marcaDe(d, ctx) }); },
  directa: directaDe({ conFechas: true, extra: (t, d) => { const n = d.puesto || d.trabajos ? otraInstitucion(t, d) : null; return n && { ...n, charla: conMensaje(txt(d.charla), t, "") }; } }),
  chipsDeResumen: chipsDeIdioma,
  review: (d, ctx) => { const a = idiomaDe(d, ctx), desde = desdeDe(d, ctx); return filaDeTraduccion(d, piezasDeCv(d, desde, a), a, desde, ctx, (f) => { const x = cvEnIdioma(cvDe(d, desde), a, f); return [x.titular, ...x.experiencia.map((e) => e.title), ...x.educacion.map((e) => e.title), x.habilidades.join(", "), x.resumen].filter(Boolean).filter((v, i, l) => l.indexOf(v) === i).join("\n"); }); },
  pide: ["trabajos", "estudios", "habilidades", "idiomas", "nivel", "telefono", "correo"],
  // «Ana Mora, Sámara, 8888 0571»: without the reading it would be taken for a job.
  soloEntero: (t, d) => !d.trabajos && t.trim().split(/\s+/).length > 3 && /\d{4}[ -]?\d{4}|@/.test(t),
  apunta: (t, d, pregunta) => ({ ...d, charla: conMensaje(txt(d.charla), t, pregunta) }),
  reglas: reglasDeCv,
  deReglas: ["corrige", "nombre_dudoso", "suelto"],
  lector: leerCv,
  siempre: (t, d, _ctx, clave) => { if (PRECIO_DEL_DOCUMENTO.test(plano(t)) && !precioDeUnServicio(t)) return { datos: d, aviso: ES_GRATIS }; if (/\?\s*$/.test(t) && /\b(?:cedula|dimex|pasaporte|passport|id number|identificacion)\b/.test(plano(t))) return { datos: d, aviso: SIN_CEDULA }; const n = quitado(plano(t), d) ?? datosPropios(t, d, clave); return n ? { datos: n } : null; },
  async preparar(d0, ctx0) {
    const desde = lenguaDe(d0, ctx0), a = idiomaDe(d0, ctx0), d: Datos = { ...(await escribirResumen(d0, enLengua(ctx0, desde))), lengua: desde };
    return conTraduccion(d, piezasDeCv(d, desde, a), a, desde, ctx0);
  },
  async execute(d, ctx) {
    const en = ctx.locale === "en", cuenta = await servidorDeDocumentos.cuenta(ctx);
    if (!cuenta) return { ok: false, error: en ? "Your session expired. Sign in again; your answers are still here." : "Su sesión expiró. Entre de nuevo; lo que contestó sigue aquí." };
    const a = idiomaDe(d, ctx), desde = desdeDe(d, ctx), f = a === desde ? (s: string) => s : pasoDe(d, piezasDeCv(d, desde, a), a);
    if (!f) return { ok: false, error: SIN_TRADUCIR(a)[ctx.locale], campos: ["idioma"] };
    const cv = cvEnIdioma(cvDe(d, desde, cuenta), a, f), id = txt(d.documento);
    const r = await servidorDeDocumentos.guardarDocumento({ id, tipo: "cv", titulo: txt(d.puesto), cv, carta: cartaInicial(cv) }, ctx);
    if (!r.ok) return r;
    return {
      ok: true, href: `${en ? "/en" : ""}/dashboard/profesional?tab=cv`, ctaLabel: en ? "Open in My panel" : "Abrir en Mi panel",
      text: `${en ? "Done. Here is your resume. If you want to change something, just tell me and I'll make it again." : "Listo. Aquí está su currículum. Si quiere cambiar algo, dígamelo y lo hago de nuevo."}${OFRECE_COPIA(d, ctx)}`,
      archivo: { name: nombreDeArchivo(cv.nombre, "CV", cv.idioma), mime: "application/pdf", url: `/api/cv/documento/${id}` },
    };
  },
});
