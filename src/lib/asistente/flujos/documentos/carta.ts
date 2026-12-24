import { definirFlujo, type Campo, type Datos } from "@/lib/asistente/flujos/tipos";
import type { ToolContext } from "@/lib/asistente/types";
import { cartaInicial, empresaDeLaVacante, nombreDeArchivo, prellenar, type Carta, type CvDocumento } from "@/lib/cv/documento";
import { MAX_OFERTA, cvParaIa, promptCarta, textoFuente, validarCarta } from "@/lib/cv/ia";
import { empresaProbable, puestoProbable } from "@/lib/cv/datos-de-vacante";
import { ES_GRATIS, PRECIO_DEL_DOCUMENTO, campoBase, campoDocumento, di, conArticulo, dicho, mayuscula, minus, nombrePropio, plano, sinPunto, txt, una } from "./_comun";
import { CAMPOS_DE_CUENTA } from "./cv";
import { conTodo, parrafoDicho, sinRepetir, sostener } from "./afirmaciones";
import { campoDichos, leerCarta, misHabilidades } from "./lector";
import { campoCharla, campoSinLeer, cartaEntera, mensajesDe } from "./entero";
import { huella, servidorDeDocumentos, suyo } from "./servidor";

/**
 * LA CARTA DE PRESENTACIÓN, HECHA EN LA CONVERSACIÓN (22-dic-2026). Se escribe
 * con el currículum de la persona, si tiene, o con lo que cuente. Nunca queda
 * nada por completar entre [corchetes]: lo que no se sabe, no se dice.
 */
const MAX_ANUNCIO = Math.min(4900, MAX_OFERTA);
const PEDIDO = /^.*?\b(?:carta(?: de presentaci[oó]n| de trabajo)?|cover letter)\b\s*/i;
/** Lo que alguien cuenta de sí mismo («trabajé 4 años…», «hablo inglés»). Un anuncio también habla de «usted» o pide requisitos. */
const DE_SI = /(?:^|[\s,.;:])((?:yo\s+)?(?:trabaj[eé]|(?<!\b(?:pedir|solicitar|buscar|busco|conseguir|un|el|al|del|para|este|puesto|carta)\s)trabajo\s+(?:en|de|como)|he\s+trabajado|llevo\s+\S+\s+a[ñn]os|tengo\s+(?:experiencia|\S+\s+(?:a[ñn]os|meses))|hablo|s[eé]\s+(?:usar|hacer|manejar|trabajar)|soy|estudi[eé]|manejo|me\s+gradu[eé]|(?:\d{1,2}|un|dos|tres|cuatro|cinco|seis|siete|ocho|nueve|diez)\s+a[ñn]os\s+(?:en|de|como|trabajando))|i(?:\s+have|\s+worked|\s+work|\s+speak|\s+am|\s+know|\s+can|\s+studied|['’]m|['’]ve)|(?:\d{1,2}|two|three|four|five|six|seven|eight|nine|ten)\s+years\s+(?:in|of|as|at|working))(?=[\s,.;]|$)/i;
const DE_ANUNCIO = /\b(?:se\s+(?:busca|necesita|solicita|requiere)|buscamos|solicitamos|necesitamos|requisitos|ofrecemos|vacante|we\s+are\s+(?:looking|hiring|seeking)|we\s+offer|requirements|responsibilities|hiring|env[ií]e?\s+(?:su\s+)?(?:cv|curr)|send\s+your)/i;
const deSiMismo = (t: string): string => { const m = DE_ANUNCIO.test(t) ? null : DE_SI.exec(t); return m ? mayuscula(t.slice(m.index).replace(/^[\s,.;:]+/, "").trim()).slice(0, 1200) : ""; };
const contarDeSi: NonNullable<Campo["desvio"]> = (t, _ctx, d) => { const x = deSiMismo(t); return x ? { datos: { destacar: txt(d.destacar) ? `${txt(d.destacar).replace(/[.\s]*$/, ".")} ${x}`.slice(0, 1200) : x } } : null; };
const esAnuncio = (t: string) => !deSiMismo(t) &&  t.trim().length > 180 || /\n.*\n/.test(t.trim());
const QUITAR = String.raw`(?:(?:es|para|el|la|de|puesto|cargo|trabajo|como|un|una|vacante|pedir|solicitar|postularme|postular|aplicar|empleo|a|al|the|for|an?|position|job|as|of|is)\s+)*`;
/** «receptionist position» → «Receptionist». */
const sinCola = (t: string) => mayuscula(sinPunto(sinPunto(t).replace(/\s+(?:position|job|role)$/i, "")));
const parrafos = (t: string) => t.split(/\n\s*\n/).map((x) => una(x, 900)).filter(Boolean);

const puesto: Campo = {
  clave: "puesto", tipo: "texto", max: 160, etiqueta: dicho("Puesto", "Position"),
  pregunta: dicho("¿Para qué puesto es la carta? También puede pegar el anuncio.", "Which position is the letter for? You can also paste the job post."),
  leer: (t) => (esAnuncio(t) ? puestoProbable(t) : sinCola(una(t.replace(new RegExp(`^\\s*${QUITAR}`, "i"), "").replace(/\s+(?:en|at)\s+\p{Lu}.*$/u, ""), 160))),
  extraer: (t) => {
    if (esAnuncio(t)) return puestoProbable(t.replace(new RegExp(`${PEDIDO.source}(?:para|for)?[^\\n]*:\\s*`, "i"), "")) || null;
    const m = PEDIDO.test(t) ? new RegExp(String.raw`^(?:para|for|de)\s+${QUITAR}([^,.;\n]{3,80}?)(?=\s+(?:en|at)\s|[,.;\n]|$)`, "i").exec(t.replace(PEDIDO, "").replace(/^[,.:;\s]*(?:(?:i am|i'm|estoy|voy a)\s+)?(?:applying|aplicando|postul[aá]ndome|aplicar|aplico)\s+(?:para|for|as|to|a|como)\s+/i, "for ")) : null;
    // «carta para Walmart»: no se sabe si es el puesto o la empresa, y se pregunta.
    return m && !/^(?:mi|my|empresa|company|work|trabajar)\b/i.test(m[1]) && !(/^\p{Lu}/u.test(m[1]) && !/puesto|position|job/i.test(t)) ? sinCola(m[1]) : null;
  },
  validar: (v) => (/\p{L}{3}/u.test(txt(v)) ? null : dicho("Dígame el puesto, por ejemplo: recepcionista.", "Tell me the position, for example: receptionist.")),
};
const empresa: Campo = {
  clave: "empresa", tipo: "texto", desvio: contarDeSi, obligatorio: false, max: 120, etiqueta: dicho("Empresa", "Company"),
  pregunta: dicho("¿En qué empresa es?", "At which company?"),
  leer: (t) => mayuscula(una(sinPunto(t.replace(/^\s*(?:en|es|at|it's)\s+(?:(?:la|el|the)\s+)?/i, "")), 120)),
  extraer: (t) => { if (esAnuncio(t)) return empresaProbable(t) || empresaDeLaVacante(t) || null; const m = PEDIDO.test(t) ? /\s(?:en|at)\s+(?:(?:el|la|the)\s+)?(\p{Lu}[^,.;\n]{1,80})/u.exec(t.replace(PEDIDO, " ")) : null; return m ? sinPunto(m[1]) : null; },
};
const anuncio: Campo = {
  clave: "anuncio", tipo: "texto", desvio: (t, ctx, d) => { const x = contarDeSi(t, ctx, d); return x && { ...x, omitir: true }; }, obligatorio: false, max: MAX_ANUNCIO, etiqueta: dicho("Anuncio", "Job post"),
  pregunta: dicho("Si tiene el anuncio, péguelo aquí y adapto la carta a lo que piden.", "If you have the job post, paste it here and I'll adapt the letter to what they ask for."),
  leer: (t) => (esAnuncio(t) || (t.trim().length >= 20 && DE_ANUNCIO.test(t)) || t.trim().length > 120 ? t.trim().slice(0, MAX_ANUNCIO) : null),
  noEntendi: dicho("Eso no parece un anuncio. Si no lo tiene, toque Omitir.", "That does not look like a job post. If you do not have it, tap Skip."),
  extraer: (t) => (esAnuncio(t) ? t.trim().slice(0, MAX_ANUNCIO) : null),
  mostrar: (_v, ctx) => di(ctx, "Incluido", "Included"),
};
const destacar = (conCv: boolean): Campo => ({
  clave: "destacar", tipo: "texto", max: 1200, extraer: (t) => deSiMismo(t) || null, obligatorio: !conCv, etiqueta: dicho("Qué destacar", "What to highlight"),
  pregunta: conCv
    ? dicho("Voy a usar su currículum. ¿Quiere destacar algo en especial?", "I'll use your resume. Do you want to highlight anything in particular?")
    : dicho("¿Qué quiere que sepan de usted? Cuénteme su experiencia y lo que sabe hacer, en dos o tres frases.", "What should they know about you? Tell me your experience and what you can do, in two or three sentences."),
  leer: (t) => t.trim().slice(0, 1200),
  validar: (v) => (conCv || txt(v).trim().split(/\s+/).length >= 3 ? null : dicho("Cuénteme un poco más: en qué ha trabajado o qué sabe hacer.", "Tell me a bit more: where you have worked or what you can do.")),
});
/** One more thing to write with, when they told little: an honest letter needs something true to say. */
const motivo: Campo = {
  clave: "motivo", tipo: "texto", obligatorio: false, extraer: false, max: 400, etiqueta: dicho("Por qué le interesa", "Why you are interested"),
  aplica: (d) => !!d.motivo || !d.carta && !!txt(d.destacar) && txt(d.destacar).split(/\s+/).length < 40,
  pregunta: dicho("Una más, si quiere: ¿por qué le interesa ese trabajo, o qué es lo que mejor hace?", "One more, if you like: why does this job interest you, or what do you do best?"), sugerencias: [dicho("Omitir", "Skip")],
  leer: (t) => t.trim().slice(0, 400),
};
/** All they told about themselves, as sentences. */
const loContado = (d: Datos): string => {
  const m = sinPunto(txt(d.motivo)).replace(/^(porque|because)\s/i, (_x, w: string) => (/^p/i.test(w) ? "Me interesa este trabajo porque " : "This job interests me because "));
  return [txt(d.destacar).replace(/([^.!?])\s*$/, "$1."), m ? `${mayuscula(m)}.` : ""].filter(Boolean).join(" ");
};
const texto: Campo = {
  clave: "carta", tipo: "texto", generado: true, max: 3800, etiqueta: dicho("Carta", "Letter"),
  pregunta: dicho("Escriba la carta como la quiere, con un renglón en blanco entre párrafos.", "Write the letter the way you want it, with a blank line between paragraphs."),
  leer: (t) => t.trim().slice(0, 3800),
};
const destinatario: Campo = { clave: "destinatario", tipo: "texto", max: 120, extraer: false, etiqueta: dicho("Dirigida a", "Addressed to"), pregunta: dicho("¿A quién va dirigida?", "Who is it addressed to?") };
const ajuste: Campo = { clave: "ajuste", tipo: "texto", max: 200, extraer: false, etiqueta: dicho("Ajuste", "Adjustment"), pregunta: dicho("¿Qué cambio?", "What should I change?"), mostrar: () => "" };

/** Lo que contó, en primera persona y como oraciones; no agrega nada. */
const enOraciones = (t: string) => una(t, 1000).split(/(?<=[.!?])\s+/).map((x) => mayuscula(x.trim().replace(/[.;,]*$/, "."))).filter((x) => /\p{L}{2}/u.test(x)).join(" ");

const ABIERTO = /^(?:cualquier puesto|any available)/i;
/** Los párrafos sin modelo: solo hechos del currículum y lo que la persona contó. */
export function cartaSimple(d: Datos, cv: CvDocumento | null, en: boolean): Pick<Carta, "apertura" | "porQueEncajo" | "porQueLaEmpresa" | "cierre"> {
  const p = minus(txt(d.puesto)), e = txt(d.empresa), t = cv?.experiencia.find((x) => !x.hidden && x.title.trim()), h = (cv?.habilidades ?? []).slice(0, 3).map(minus);
  const propia = /^(por cuenta propia|self-employed)$/i.test(t?.organization ?? ""), donde = t?.organization ? (propia ? (en ? ", self-employed" : " por cuenta propia") : ` ${en ? "at" : "en"} ${t.organization}`) : "";
  const junta = (x: string[]) => (x.length > 1 ? `${x.slice(0, -1).join(", ")} ${en ? "and" : "y"} ${x.at(-1)}` : x[0] ?? "");
  return {
    apertura: ABIERTO.test(txt(d.puesto)) ? (en ? `I am writing because I would like to work ${e ? `at ${e}` : "with your team"}.` : `Les escribo porque me interesa trabajar ${e ? `en ${e}` : "en su equipo"}.`) : en ? `I am writing to apply for the ${txt(d.puesto)} position${e ? ` at ${e}` : ""}.` : `Les escribo para postularme al puesto de ${p}${e ? ` en ${e}` : ""}.`,
    porQueEncajo: [
      txt(d.destacar) ? enOraciones(txt(d.destacar)) : "",
      t ? (en ? `I have worked as ${conArticulo(minus(t.title))}${donde}.` : `Tengo experiencia como ${minus(t.title)}${donde}.`) : "",
      misHabilidades(h, en, junta),
    ].filter(Boolean).join(" ").slice(0, 900),
    porQueLaEmpresa: "",
    cierre: en ? "I would welcome the chance to talk about how I can help your team. Thank you for your time." : "Me gustaría conversar sobre cómo puedo aportar a su equipo. Muchas gracias por su tiempo.",
  };
}
const CORCHETES = /\[[^\]]*\]/;
async function escribir(d0: Datos, ctx: ToolContext): Promise<string> {
  const d: Datos = { ...d0, destacar: loContado(d0) };
  const en = ctx.locale === "en", propio = await servidorDeDocumentos.ultimoCv(ctx), simple = cartaSimple(d, propio?.idioma === ctx.locale ? propio : null, en); // un currículum en el otro idioma no se mezcla
  const base = { ...(propio ?? prellenar({ nombre: "-" }, ctx.locale)), idioma: ctx.locale, titular: propio?.titular ?? "" };
  // Lo que quiere destacar es un hecho suyo, igual que su currículum.
  const fuente = cvParaIa({ ...base, resumen: [base.resumen, txt(d.destacar)].filter(Boolean).join(" ") });
  const datos = { puesto: txt(d.puesto), empresa: txt(d.empresa), destinatario: txt(d.destinatario) }, oferta = txt(d.anuncio);
  let r: ReturnType<typeof validarCarta> = null;
  if (ctx.ia) {
    const p = promptCarta(fuente, oferta, datos), pide = txt(d.ajuste);
    r = await ctx.ia({ ...p, user: `${p.user}\n\n${en ? 'Write full, connected sentences in the first person, always with "I" ("I worked", "I have"). It must sound like a person talking to another one: say why the experience serves for this position instead of listing facts, and do not repeat a fact in two paragraphs. Keep the years, places and alternative position exactly as told. About the person say only what they told, in their words: no quality, experience or skill they did not mention.' : 'Escriba oraciones completas y enlazadas, en primera persona ("Tengo", "Trabajé"), en tono cordial. Debe sonar a una persona que le habla a otra: diga por qué esa experiencia sirve para el puesto en vez de enumerar datos, y no repita un mismo dato en dos párrafos. Conserve los años, los lugares y el puesto alternativo tal como los dijo. De la persona diga solo lo que ella contó, con sus palabras: ninguna cualidad, experiencia ni habilidad que no haya dicho. Palabras de todos los días: nada de "Postulo", "concertar", "desempeño de mis funciones" ni "me brindó".'}${txt(d.destacar) ? `\n\nLO QUE QUIERE DESTACAR (todo tiene que quedar dicho en la carta):\n${txt(d.destacar)}` : ""}${pide ? `\n\nCÓMO LA QUIERE (estilo, no es un dato; el cambio se debe notar):\n${pide}${txt(d.carta) ? `\n\nCARTA ANTERIOR, que pidió cambiar:\n${txt(d.carta).slice(0, 1800)}` : ""}` : ""}` }, 1200, (j) => validarCarta(j, fuente, oferta, datos)).catch(() => null);
  }
  // Sin anuncio no se cita ninguno.
  const citaAnuncio = (x: string) => !oferta && /\b(?:oferta (?:de empleo|laboral|de trabajo)|su (?:oferta|anuncio|publicaci[oó]n)|(?:job|your) (?:post(?:ing)?|ad(?:vertisement)?|offer))\b/i.test(x);
  // What it says about the person is what the person said (afirmaciones.ts). A sentence with something else is written again once.
  const o = { suyo: textoFuente({ ...fuente, titular: "" }), puesto: `${datos.puesto}\n${datos.empresa}\n${datos.destinatario}`, anuncio: oferta };
  const escrito = (k: keyof typeof simple) => (r && !CORCHETES.test(r.carta[k]) && !citaAnuncio(r.carta[k]) ? r.carta[k] : "");
  const [apertura, encajo, empresa, cierre] = await sostener([escrito("apertura"), escrito("porQueEncajo"), escrito("porQueLaEmpresa"), escrito("cierre")], (x) => parrafoDicho(x, o) !== "", `${o.suyo}\n${en ? "Position wanted (not experience)" : "Puesto que pide (no es experiencia)"}: ${datos.puesto}`, ctx);
  const p = { apertura: apertura || simple.apertura, encajo: encajo || (r ? "" : simple.porQueEncajo), empresa, cierre: cierre || simple.cierre };
  // Everything they asked to say is in the letter: what the model left out goes in with their own words, whole.
  if (r) [p.encajo, p.empresa] = conTodo([p.encajo, p.empresa], enOraciones(txt(d.destacar)), Object.values(p).join(" "));
  p.encajo ||= simple.porQueEncajo;
  if (/\b(?:mas (?:corta|breve|pequena)|shorter|briefer|resum\w*)\b/.test(plano(txt(d.ajuste)))) { p.empresa = ""; p.cierre = en ? "Thank you for your time." : "Muchas gracias por su tiempo."; }
  return sinRepetir([p.apertura, p.encajo, p.empresa, p.cierre]).map((x) => x.trim()).filter(Boolean).join("\n\n");
}
/** Los párrafos, en las cuatro partes del editor de la carta. */
export function cartaDe(d: Datos, cv: CvDocumento): Carta {
  const p = parrafos(txt(d.carta)), medio = p.slice(1, -1);
  return {
    ...cartaInicial(cv, { puesto: txt(d.puesto), empresa: txt(d.empresa) }), ...(txt(d.destinatario) ? { destinatario: txt(d.destinatario) } : {}),
    ...(d.tipo && d.tipo !== "empleo" ? { puesto: "", asunto: txt(d.asunto), ...(txt(d.destinatario) ? {} : { destinatario: "", saludo: cv.idioma === "en" ? "To whom it may concern:" : "A quien corresponda:" }) } : {}),
    apertura: p[0] ?? "", porQueEncajo: medio.length > 1 ? medio.slice(0, -1).join("\n\n") : medio[0] ?? "", porQueLaEmpresa: medio.length > 1 ? medio.at(-1)! : "", cierre: p.length > 1 ? p.at(-1)! : "",
  };
}

/**
 * What `entero` leaves noted: which letter it is, its subject and how to reach the person. A letter that is not for a job asks for no
 * position, company or job post, only for what it has to say.
 */
const oculto = (clave: string): Campo => ({ clave, tipo: "texto", generado: true, extraer: false, max: 20, etiqueta: dicho("", ""), pregunta: dicho("", ""), mostrar: () => "" });
const dado = (clave: string, es: string, en: string, max = 120): Campo => ({ clave, tipo: "texto", generado: true, extraer: false, max, etiqueta: dicho(es, en), pregunta: dicho(`¿Qué pongo en "${es}"?`, `What should "${en}" say?`) });
const contenido: Campo = {
  clave: "contenido", tipo: "texto", extraer: false, max: 1200, etiqueta: dicho("Qué debe decir", "What it should say"), aplica: (d) => !d.carta, mostrar: () => "",
  pregunta: (d) => d.tipo === "empleo" ? dicho("¿Qué quiere que sepan de usted? Cuénteme su experiencia y lo que sabe hacer, en dos o tres frases.", "What should they know about you? Tell me your experience and what you can do, in two or three sentences.")
    : d.tipo === "renuncia" ? dicho("Cuénteme su nombre, en qué puesto y lugar trabaja y cuál sería su último día.", "Tell me your name, your position and workplace, and your last day.")
      : d.tipo === "recomendacion" ? dicho("Cuénteme a quién recomienda, qué trabajo le hizo, por cuánto tiempo y qué quiere decir de esa persona.", "Tell me who you recommend, what work they did for you, for how long and what you want to say about them.")
        : dicho("¿Para quién es la carta y qué quiere decirle? Cuénteme los datos con sus palabras.", "Who is the letter for and what do you want to say? Tell me the details in your own words."),
};
const camposEnteros = (d: Datos): Campo[] => [
  campoDocumento, campoCharla, campoSinLeer, campoDichos, oculto("tipo"), oculto("idioma"), ...(d.asunto ? [dado("asunto", "Asunto", "Subject", 90)] : []), ...(d.tipo === "empleo" ? [puesto] : d.puesto ? [{ ...puesto, obligatorio: false, extraer: false } as Campo] : []),
  ...(d.empresa ? [{ ...empresa, extraer: false } as Campo] : []), ...(d.anuncio ? [{ ...anuncio, extraer: false } as Campo] : []), contenido, ...(d.destinatario ? [destinatario] : []), CAMPOS_DE_CUENTA.nombre,
  ...(d.telefono ? [{ ...dado("telefono", "Teléfono", "Phone", 20), mostrar: (v) => txt(v).replace(/^(\d{4})(\d{4})$/, "$1-$2") } as Campo] : []), ...(d.correo ? [dado("correo", "Correo", "Email")] : []), texto, campoBase,
];

export function corregirCarta(t0: string, d: Datos, ctx: ToolContext): Datos | null {
  const t = plano(t0);
  const a = /\b(?:dirigida|dir[ií]jala|dirigirla|addressed|address it)\s+(?:a|al|to)\s+(.{2,100})$/i.exec(t0)?.[1];
  if (a) return { ...d, destinatario: mayuscula(sinPunto(a)) };
  const dato = /\b(puesto|empresa|position|company)\s+(?:correct[oa]\s+)?(?:es|is|a|to|sea|por)\s+(.{2,120})$/i.exec(t0);
  if (dato) { const c = /puesto|position/i.test(dato[1]) ? puesto : empresa, v = c.leer!(dato[2], ctx, d) as string; return v ? { ...d, [c.clave]: v } : null; }
  const suyo = contarDeSi(t0, ctx, d);
  if (suyo && !/\?\s*$/.test(t0)) return { ...d, ...suyo.datos };
  if (esAnuncio(t0)) return { ...d, anuncio: t0.trim().slice(0, MAX_ANUNCIO) };
  const mas = /^\s*(?:y\s+)?(?:agregu?e|agregar|ponga|poner|mencione|diga|incluya|sume|a[ñn]ada|p[oó]ngale|agr[eé]guele|d[ií]gales?|add|mention|include|say|also)\s+(?:tambi[eé]n\s+)?(?:que\s+|that\s+)?(.{3,400})$/i.exec(t0)?.[1];
  if (mas) return { ...d, destacar: `${txt(d.destacar) ? `${txt(d.destacar).replace(/[.\s]*$/, ".")} ` : ""}${mayuscula(sinPunto(mas))}.`.slice(0, 1200) };
  // «No hable de la soda», «quite lo del inglés»: the sentence with those words goes out.
  const fuera = /^\s*(?:y\s+)?(?:no\s+(?:hable|diga|mencione|ponga)|quite|quitar|saque|borre|remove|delete|don'?t\s+(?:mention|say))\s+(?:lo\s+)?(?:de(?:l)?\s+|que\s+|about\s+)?(.{3,80})$/i.exec(t0)?.[1];
  // «No ponga los años»: only the number goes, the experience stays.
  if (fuera && /^(?:los |las |the |de los |cuantos )*(?:anos|years)\b/.test(plano(fuera))) return { ...d, destacar: txt(d.destacar).replace(/\s*(?:por |durante |de |for )?\b(?:\d{1,2}|un|dos|tres|cuatro|cinco|seis|one|two|three|four|five)\s+(?:a[ñn]os?|years?)\b(?:\s+de(?= experiencia))?/giu, "").trim(), ajuste: una(t0, 200) };
  if (fuera) {
    const claves = (plano(fuera).match(/[a-z0-9]{4,}/g) ?? []).map((w) => w.slice(0, 5)), toca = (x: string) => claves.some((w) => plano(x).includes(w));
    const antes = txt(d.destacar), queda = antes.split(/(?<=[.!?])\s+|,\s+|\s+y\s+/).filter((x) => !toca(x)).join(", ").replace(/([.!?]),/g, "$1");
    if (claves.length && queda !== antes) return { ...d, destacar: queda, ajuste: una(t0, 200) };
    return ctx.ia ? { ...d, ajuste: una(t0, 200) } : null;
  }
  // El estilo lo cambia el modelo; sin él no se promete.
  if (ctx.ia && /\b(mas|menos|more|less|shorter|longer|otra version|diferente|different|rewrite|reescrib\w*)\b/.test(t) && t0.length <= 200) return { ...d, ajuste: una(t0, 200) };
  return null;
}

export default definirFlujo({
  id: "hacer_carta",
  titulo: dicho("Carta", "Letter"),
  description: "Hacer una carta en la conversación: de presentación para un puesto, de renuncia, de recomendación, al dueño de la casa, un reclamo. Entrega el PDF ahí mismo.",
  auth: "signed_in",
  pantalla: "carta",
  trabajando: dicho("Redactando su carta...", "Writing your letter..."),
  confirmar: dicho("Crear carta", "Create letter"),
  empieza: /\b(carta de presentacion|cover letter)\b|^(?:\w+ ){0,3}(?:quiero|necesito|ocupo|quisiera) recomendar a (?:un|una|mi|la|el)\b|\bcarta para (?:pedir|solicitar|buscar|un|el|aplicar|postular\w*)\b.{0,20}\b(?:trabajo|empleo|puesto|brete)\b|\b(hacer|haga(me)?|haz|crear|cree(me)?|preparar|prepare(me)?|redactar|redacte(me)?|escribir|escriba(me)?|quiero|necesito|ocupo) (una |la |mi )?carta\b(?! de (?:vinos|menu))|\b(?:ayud\w*|escrib\w*|redact\w*|prepar\w*|hac\w*|hag\w*|renunciar|write|writing|draft)\b.{0,30}\b(?:una|la|mi|a|the|my) (?:carta(?! de (?:vinos|menu))|(?:resignation |recommendation )?letter)\b/,
  documento: { campo: "documento", esSuyo: (id, ctx) => suyo("carta", id, ctx) },
  campos: async (d, ctx) => d.tipo ? camposEnteros(d) : [campoDocumento, campoCharla, campoSinLeer, campoDichos, puesto, empresa, anuncio, destacar((await servidorDeDocumentos.ultimoCv(ctx))?.idioma === ctx.locale), motivo, ...(d.destinatario ? [destinatario] : []), ...(d.ajuste ? [ajuste] : []), CAMPOS_DE_CUENTA.nombre, texto, campoBase],
  corregir: corregirCarta,
  async entero(t, donde, ctx) {
    // A pasted job post says what they ask for: it is kept apart from what the person tells.
    const d = donde.datos, pegado = esAnuncio(t) && DE_ANUNCIO.test(t);
    return cartaEntera(pegado ? di(ctx, "(pegó el anuncio del puesto)", "(pasted the job post)") : t, { ...donde, datos: pegado ? { ...d, anuncio: t.trim().slice(0, MAX_ANUNCIO) } : d }, ctx);
  },
  lector: leerCarta,
  siempre: (t, d) => { if (PRECIO_DEL_DOCUMENTO.test(plano(t))) return { datos: d, aviso: ES_GRATIS }; const n = nombrePropio(t); return n ? { datos: { ...d, nombre: n } } : null; },
  async preparar(d, ctx) {
    // Written already, with the whole conversation. Without the model at that moment: their own sentences.
    if (d.tipo && txt(d.carta)) return d;
    if (d.tipo && d.tipo !== "empleo") return { ...d, carta: enOraciones(txt(d.contenido) || mensajesDe(txt(d.charla)).slice(1).join(". ")) };
    if (d.tipo && !txt(d.destacar)) d = { ...d, destacar: txt(d.contenido) };
    // Se escribe otra vez solo si cambió algo de la carta: no por el nombre ni al volver de iniciar sesión.
    const base = huella([d.puesto, d.empresa, d.anuncio, d.destacar, d.motivo, d.destinatario, d.ajuste, ctx.locale, (await servidorDeDocumentos.ultimoCv(ctx))?.experiencia]);
    return txt(d.carta) && d.base === base ? d : { ...d, carta: await escribir(d, ctx), base };
  },
  async execute(d, ctx) {
    const en = ctx.locale === "en", [cuenta, propio] = await Promise.all([servidorDeDocumentos.cuenta(ctx), servidorDeDocumentos.ultimoCv(ctx)]);
    if (!cuenta) return { ok: false, error: en ? "Your session expired. Sign in again; your answers are still here." : "Su sesión expiró. Entre de nuevo; lo que contestó sigue aquí." };
    const base = propio ?? prellenar({ correo: cuenta.correo, telefono: cuenta.telefono.replace(/^(\d{4})(\d{4})$/, "$1-$2"), ubicacion: cuenta.ubicacion, enlace: cuenta.enlace }, ctx.locale);
    const cv: CvDocumento = { ...base, idioma: d.idioma === "es" || d.idioma === "en" ? d.idioma : ctx.locale, nombre: txt(d.nombre), titular: d.tipo && d.tipo !== "empleo" ? base.titular : txt(d.puesto), ...(txt(d.telefono) ? { telefono: txt(d.telefono).replace(/^(\d{4})(\d{4})$/, "$1-$2") } : {}), ...(txt(d.correo) ? { correo: txt(d.correo) } : {}) }, id = txt(d.documento);
    const r = await servidorDeDocumentos.guardarDocumento({ id, tipo: "carta", titulo: [txt(d.asunto) || txt(d.puesto), txt(d.empresa)].filter(Boolean).join(" · ") || di(ctx, "Carta", "Letter"), cv, carta: cartaDe(d, cv) }, ctx);
    if (!r.ok) return r;
    return {
      ok: true, href: `${en ? "/en" : ""}/dashboard/profesional?tab=carta`, ctaLabel: en ? "Open in My panel" : "Abrir en Mi panel",
      text: en ? "Done. Here is your letter. If you want to change something, just tell me and I'll make it again." : "Listo. Aquí está su carta. Si quiere cambiar algo, dígamelo y la hago de nuevo.",
      archivo: { name: nombreDeArchivo(cv.nombre, "Carta", cv.idioma), mime: "application/pdf", url: `/api/cv/documento/${id}` },
    };
  },
});
