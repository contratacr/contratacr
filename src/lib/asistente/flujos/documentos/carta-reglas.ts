import type { Datos, Reglas } from "@/lib/asistente/flujos/tipos";
import type { ToolContext } from "@/lib/asistente/types";
import { dicho, mayuscula, nombrePropio, plano, sinGritar, sinPunto, txt, una } from "./_comun";
import { enVezDe, loQueEstaMal, reemplazo, seVuelveAPedir, sinCorregir, valorCorrecto } from "./correccion";
import { clasificarNombre, nombreYResto, sinPresentar } from "./nombres";

/**
 * A LETTER THAT IS NOT FOR A JOB, WHEN THE MODEL DOES NOT ANSWER (24-Dec-2026): a resignation is never written as a job application. It is
 * put together with the person's own sentences; the rules only add which letter it is and the closing. Pure.
 */
export function tipoDeCarta(texto: string): "renuncia" | "recomendacion" | "otra" | null {
  const t = plano(texto);
  if (/\b(?:renunci\w*|resign\w*)\b/.test(t)) return "renuncia";
  if (/\b(?:recomend\w*|recomiend\w*|recommend\w*|ref(?:e?re|re)nce letter)\b/.test(t)) return "recomendacion";
  if (/\b(?:presentacion|cover|puesto|trabajo|empleo|brete|vacante|job|position|postul\w*|aplicar|apply\w*)\b/.test(t)) return null;
  return /\b(?:carta|letter) (?:de (?:queja|reclamo|autorizacion|permiso|agradecimiento)|(?:para|al?|to|for) (?:el|la|los|las|mi|mis|al|my|the|our|a|an) ?\w|a \w)|\b(?:complaint|authorization|thank you) letter\b/.test(t) ? "otra" : null;
}
const DESTINO = /\b(?:carta|letter)\s+(?:para|al?|to|for)\s+((?:(?:el|la|los|las|mi|mis|my|the|our)\s+)?[^,.;:\n\d]{3,60}?)(?=\s*(?:$|[,.;:\n])|\s+(?:porque|explic\p{L}+|para|pidi\p{L}+|dici\p{L}+|sobre|asking|telling|because|about|to|que\s+(?:me|le|no|va))(?!\p{L}))/iu;
const ASUNTO: Record<string, [string, string]> = { renuncia: ["Carta de renuncia", "Letter of resignation"], recomendacion: ["Carta de recomendación", "Letter of recommendation"] };
const sinCarta = (d: Datos): Datos => { const { carta: _, base: __, carta_otra: ___, ...x } = d; void _; void __; void ___; return x; };
const frases = (t: string) => t.split(/(?<=[.!?])\s+|\n+/).map((x) => sinPunto(x)).filter((x) => /\p{L}{2}/u.test(x));
const suma = (a: string, b: string) => [a.replace(/([^.!?])\s*$/, "$1."), mayuscula(sinPunto(b))].filter(Boolean).join(" ").slice(0, 1200);
const FIRMA = /^\s*(?:(?:la\s+)?firm[oa](?:\s+yo)?|(?:y\s+)?la\s+firma|(?:it\s+is\s+)?signed(?:\s+by)?|from|de\s+parte\s+de|mi\s+nombre\s+es|me\s+llamo|my\s+name\s+is|soy|i\s+am|i['’]m)\s*[,:]?\s+/i;
const DIRIGIDA = /^\s*(?:(?:es|va|it\s+is|it['’]s)\s+)?(?:(?:dirigida|addressed)\s+)?(?:a|al|para|to|for)\s+((?:(?:don|do[ñn]a|sra?\.?|mrs?\.?|ms\.?|lic\.?|ing\.?|dra?\.?|el|la|los|las|the)\s+)?\p{L}[\p{L}'’. ]{2,60})$/iu;
const ULTIMO = /(?:[uú]ltimo\s+d[ií]a|last\s+day)(?:\s+(?:de\s+trabajo|of\s+work))?\s*(?:es|ser[ií]a|ser[aá]|is|will\s+be|would\s+be|to|a|al|:)\s+([^.;\n]{3,60})/i;
const CIFRA = /(?:[$₡]\s*)?\d[\d.,]*(?:\s*(?:mil|millones|colones|d[oó]lares|dollars|thousand)(?!\p{L}))*/iu;
/** «El depósito es de 250 mil»: the amount that follows that word in what they had told. null = it is not clear which one. */
function otroMonto(antes: string, texto: string): string | null {
  const m = new RegExp(String.raw`(?:^|\s)(?:el|la|los|las|the|my|mi)\s+([\p{L} ]{3,40}?)\s+(?:es|son|era|eran|is|are|was|were)\s+(?:de\s+)?(${CIFRA.source})\s*(?:,?\s*(?:no|not)\s.*)?$`, "iu").exec(sinPunto(texto)); if (!m) return null;
  const clave = plano(m[1]).split(" ").at(-1)!, i = plano(antes).indexOf(clave); if (clave.length < 4 || i < 0 || plano(antes).length !== antes.length) return null;
  const cola = antes.slice(i), c = CIFRA.exec(cola.replace(/\d{1,2}\s+(?:de\s+)?(?:enero|febrero|marzo|abril|mayo|junio|julio|agosto|sep?tiembre|octubre|noviembre|diciembre)/gi, (x) => "x".repeat(x.length)));
  return c ? antes.slice(0, i + c.index) + sinPunto(m[2]) + cola.slice(c.index + c[0].length) : null;
}
export async function reglasDeCarta(texto: string, d: Datos, ctx: ToolContext, { clave, inicio }: { clave: string | null; inicio: boolean }): Promise<Reglas | null> {
  const en = ctx.locale === "en", t = plano(sinPunto(texto));
  // A name where the position was asked signs the letter; it is never the position.
  const firma = clave === "puesto" && !inicio ? sinPresentar(sinPunto(texto)) : "";
  if (firma && clasificarNombre(firma) === "nombre") return { datos: { ...d, nombre: sinGritar(firma) }, aviso: dicho("Es el nombre que llevará la carta.", "That is the name the letter will carry.") };
  if (!d.tipo) {
    const tipo = inicio || !txt(d.puesto) && !txt(d.empresa) ? tipoDeCarta(texto) : null; if (!tipo) return clave === "correccion" ? corrige(texto, d) : malo(texto, d);
    const a = tipo === "otra" ? DESTINO.exec(sinPunto(texto))?.[1]?.replace(/^(?:el|la|los|las|mi|mis|my|the|our)\s+/i, "") : "", mas = /^[^\n]*?\b(?:carta|letter)\b[^,.;:\n]{0,60}[,.;:\n]\s*(\S[\s\S]{19,})$/i.exec(texto)?.[1];
    const base: Datos = { ...sinCarta(d), tipo, ...(ASUNTO[tipo] ? { asunto: ASUNTO[tipo][en ? 1 : 0] } : {}), ...(a ? { destinatario: mayuscula(una(a, 100)) } : {}) };
    delete base.puesto; delete base.empresa;
    const r = tipo === "recomendacion" ? RECOMENDADO.exec(texto)?.[1] : ""; const suyo = r ? en ? `I recommend ${r}.` : `Recomiendo a ${r}.` : "";
    const x = mas ? await contar(mas, base) : { datos: base };
    return x && suyo ? { ...x, datos: { ...x.datos, contenido: suma(suyo, txt(x.datos.contenido)).replace(/\s*$/, "") } } : x;
  }
  if (clave === "correccion") return corrige(texto, d);
  if (d.tipo === "empleo") return malo(texto, d);
  const mal = malo(texto, d); if (mal) return { ...mal, datos: sinCarta(mal.datos) };
  const quita = /^(?:por favor )?(?:quite|quitar|saque|borre|remove|delete|take out)\s+(?:lo\s+(?:de|del)\s+|(?:el|la|los|las|the)\s+)?(.{3,60})$/i.exec(sinPunto(texto))?.[1];
  if (quita && txt(d.contenido)) { const w = (plano(quita).match(/[a-z]{4,}/g) ?? []), l = frases(txt(d.contenido)), q = l.filter((x) => !w.some((y) => plano(x).includes(y))); return w.length && q.length && q.length < l.length ? { datos: { ...sinCarta(d), contenido: q.map((x) => `${x}.`).join(" ") } } : null; }
  return contar(texto, d, clave, t);
}
const corrige = (texto: string, d: Datos): Reglas | null => { const k = txt(d.corrige), v = valorCorrecto(k, texto); return v ? { datos: { ...sinCorregir(d), [k]: v } } : null; };
function malo(texto: string, d: Datos): Reglas | null {
  const m = loQueEstaMal(texto); if (!m || !seVuelveAPedir(m.dato)) return null;
  const v = m.dato === "nombre" ? "" : valorCorrecto(m.dato, texto); return v ? { datos: { ...d, [m.dato]: v } } : { datos: { ...d, corrige: m.dato }, reabre: "correccion" };
}
const MES = String.raw`(?:enero|febrero|marzo|abril|mayo|junio|julio|agosto|septiembre|setiembre|octubre|noviembre|diciembre|january|february|march|april|may|june|july|august|september|october|november|december)`;
/** The whole of it is a day: «el 17 de enero», «January 17», «Friday the 3rd». */
const SOLO_DIA = new RegExp(String.raw`^(?:(?:el|on|the|para|lunes|martes|mi[eé]rcoles|jueves|viernes|s[aá]bado|domingo|monday|tuesday|wednesday|thursday|friday|saturday|sunday)\s+)*(?:\d{1,2}(?:st|nd|rd|th)?(?:\s+(?:de|of)\s+${MES})?|${MES}\s+\d{1,2}(?:st|nd|rd|th)?|\d{1,2}[/-]\d{1,2})(?:,?\s+(?:de(?:l)?\s+|of\s+)?\d{4})?$`, "iu");
const PASA_A = /^\s*(?:(?:por\s+favor|please|can\s+you|puede)[\s,]+)*(?:c[aá]mbi\p{L}*|p[oó]ng\p{L}*|p[aá]s\p{L}*|d[eé]j\p{L}*|change|make|move|set|put)\s+(?:(?:it|that|lo|la|(?:the|el|la)\s+(?:last\s+)?(?:day|date|d[ií]a|fecha|[uú]ltimo\s+d[ií]a))\s+)?(?:(?:to|a|al|para|on|for)\s+)?(.{1,40})$/iu;
/** One day for the other; the month that was not said again stays. */
function otroDia(antes: string, dia: string): string {
  const x = sinPunto(dia.replace(/^(?:el|on|the|para)\s+/i, "")), mes = new RegExp(String.raw`\s+de\s+${MES}.*$`, "iu").exec(antes)?.[0], m2 = new RegExp(`^(${MES})\\s+\\d`, "iu").exec(antes)?.[1];
  return /^\d{1,2}(?:st|nd|rd|th)?$/.test(x) ? mes ? x + mes : m2 ? `${m2} ${x}` : x : x;
}
/** «No es el 15, es el 30 de enero», «no es Marta, es Martha»: it goes where the old one was. null = it is not in the letter. */
function enSuLugar(texto: string, d: Datos): Datos | null {
  const v = enVezDe(sinPunto(texto)), ultimo = txt(d.ultimo_dia);
  if (!v) { const x = ultimo ? sinPunto(PASA_A.exec(texto)?.[1] ?? texto) : ""; return x && SOLO_DIA.test(x) ? { ...d, ultimo_dia: otroDia(ultimo, x) } : null; }
  if (ultimo && SOLO_DIA.test(v.es) && ` ${plano(ultimo)} `.includes(` ${plano(v.era.replace(/^(?:el|the)\s+/i, ""))} `)) return { ...d, ultimo_dia: otroDia(ultimo, v.es) };
  if (SOLO_DIA.test(v.es) && SOLO_DIA.test(v.era)) {
    const hay = txt(d.contenido), n = /\d{1,2}/.exec(v.era)![0], m = new RegExp(String.raw`(?<!\d)(?:${n}\s+(?:de|of)\s+${MES}|${MES}\s+${n})(?!\d)`, "iu").exec(hay);
    return m ? { ...d, contenido: hay.slice(0, m.index) + otroDia(m[0], v.es) + hay.slice(m.index + m[0].length) } : null;
  }
  for (const k of ["destinatario", "nombre", "empresa", "contenido"]) { const x = txt(d[k]) && reemplazo(txt(d[k]), v.era, v.es); if (x) return { ...d, [k]: x }; }
  return null;
}
const DICE_LUGAR = /^(?:(?:la|el|the|mi|my)\s+)?(?:empresa|compa[ñn][ií]a|lugar(?:\s+de\s+trabajo)?|patrono|company|workplace|employer|business)\s+(?:es|is|se\s+llama|is\s+called)\s+(.{2,80})$/iu, TRABAJA_EN = /^(?:[Yy]o\s+)?(?:[Tt]rabajo|[Ll]aboro|[Ii]\s+work)\s+(?:en|para|at|for)\s+(?:(?:el|la|los|las|the)\s+)?(\p{Lu}[^,;]{2,60})$/u;
const DOS_MAYUSCULAS = /^\p{Lu}[\p{L}'’&.]*(?:\s+(?:(?:de|del|la|el|los|las|y|and|of|the)\s+)*\p{Lu}[\p{L}'’&.]*){1,5}$/u, UN_OFICIO = /^(?!cafeter|ferreter)\p{L}+(?:ero|era|ista)(?!\p{L})/iu;
/** Where they work, said by itself. It is never a sentence of the letter. */
function lugarDicho(x: string, clave: string | null): string {
  const m = DICE_LUGAR.exec(x)?.[1] ?? TRABAJA_EN.exec(x)?.[1]; if (m) return m;
  if (clave === "empresa" && x.split(" ").length <= 8) return x.replace(/^(?:en|at|para|for|es)\s+(?:(?:el|la|the)\s+)?/i, "");
  return clave === "contenido" && DOS_MAYUSCULAS.test(x) && !UN_OFICIO.test(x) && clasificarNombre(x) === null ? x : "";
}
const ME_LLAMO = /(?:^|[,;.]\s*|\s+(?:y|and)\s+)(?:yo\s+)?(?:me\s+llamo|mi\s+nombre\s+es|my\s+name\s+is)\s+(\p{Lu}[\p{L}'’]+(?:\s+(?:(?:de|del|la)\s+)*\p{Lu}[\p{L}'’]+){0,4})(?=\s*(?:[,;.]|$|\s(?:y|and)\s))/u;
const LUGAR_Y_PUESTO = /^(?:yo\s+)?(?:trabajo|laboro|i\s+work)\s+(?:en|para|at|for)\s+(?:(?:el|la|the)\s+)?([^,;]{3,60}?)\s+(?:como|de|as)\s+(?:(?:un|una|an?|the)\s+)?(\p{L}[\p{L} ]{2,40})$/iu;
/** «Una carta de recomendación para mi empleada Flor Ruiz»: who it is about. */
const RECOMENDADO = /\b(?:carta|letter)\b[^,.;\n]*?\s(?:para|a|de|for|of)\s+(?:(?:mi|la|el|un|una|my|the)\s+)?(?:\p{Ll}+\s+){0,2}?(\p{Lu}\p{Ll}+(?:\s+(?:(?:de|del|la)\s+)*\p{Lu}\p{Ll}+){1,3})(?!\p{L})/u;
/** What they tell goes in with their words; who signs, who gets it and the last day have their own place. */
async function contar(texto: string, d0: Datos, clave: string | null = null, t = plano(sinPunto(texto))): Promise<Reglas | null> {
  const d = sinCarta(d0), hay = txt(d.contenido), limpio = sinPunto(texto.replace(/^\s*(?:(?:no|perd[oó]n|disculpe|me\s+equivoqu[eé]|actually|sorry|wait|(?:eso\s+)?est[aá]\s+mal|that['’]?s?\s+(?:is\s+)?wrong|mejor|en\s+realidad)[\s,.:]+)+/i, ""));
  if (/^(?:si|no|ok|yes|listo|done|omitir|skip|gracias|thanks|eso es todo|nada mas|that'?s all|that is all|nothing else|sigamos|continue)$/.test(t)) return null;
  const firma = FIRMA.test(limpio) ? sinPunto(limpio.replace(FIRMA, "").replace(/^yo\s*,?\s*/i, "")) : limpio, n = nombrePropio(limpio) || (["nombre", "duda"].includes(clasificarNombre(firma) ?? "") ? firma : "");
  if (n) return { datos: { ...d, nombre: sinGritar(n) } };
  const donde = d.tipo === "renuncia" ? lugarDicho(limpio, clave) : ""; if (donde) return { datos: { ...d, empresa: mayuscula(una(donde, 120)) } };
  const cambiado = hay || d.ultimo_dia ? enSuLugar(texto, d) : null; if (cambiado) return { datos: cambiado };
  const a = DIRIGIDA.exec(limpio)?.[1]; if (a && a.split(" ").length <= 7) return { datos: { ...d, destinatario: mayuscula(una(a.replace(/^(?:el|la|los|las|the)\s+/i, ""), 100)) } };
  const dia = d.tipo === "renuncia" ? ULTIMO.exec(limpio) : null, nuevoDia = dia ? sinPunto(dia[1]).replace(/^(?:el|the)\s+(?=\d)/i, "") : clave === "ultimo_dia" || d.tipo === "renuncia" && SOLO_DIA.test(limpio) ? limpio : "";
  if (nuevoDia && (hay || d.empresa || clave === "ultimo_dia" || SOLO_DIA.test(limpio)) && limpio.length < 120) return { datos: { ...d, ultimo_dia: nuevoDia } };
  if (hay) { const x = otroMonto(hay, limpio); if (x) return { datos: { ...d, contenido: x } }; }
  if (hay && limpio !== sinPunto(texto)) return { datos: d0, aviso: dicho("No pude aplicar ese cambio. Escríbame la frase completa como debe quedar, o dígame qué quito.", "I could not make that change. Write the full sentence as it should be, or tell me what to take out.") };
  const agrega = /^\s*(?:y\s+)?(?:agregu?e|agregar|ponga|incluya|a[ñn]ada|diga|mencione|add|include|mention|say)\s+(?:tambi[eé]n\s+|also\s+)?(?:que\s+|that\s+)?(.{3,})$/i.exec(limpio)?.[1];
  if (!agrega && clave !== "contenido" && hay || !agrega && t.split(" ").length < 3) return null;
  let dice = agrega ?? limpio; const suyo = nombreYResto(dice); const datos: Datos = { ...d };
  if (suyo && FIRMA.test(dice)) { datos.nombre = suyo.nombre; dice = suyo.resto; }
  // «…, me llamo Rosa Mena y …»: who signs, in the middle of the rest.
  const medio = !datos.nombre || datos.nombre === d.nombre ? ME_LLAMO.exec(dice) : null;
  if (medio && clasificarNombre(sinPunto(medio[1])) === "nombre") { datos.nombre = sinGritar(sinPunto(medio[1])); dice = sinPunto(`${dice.slice(0, medio.index)}, ${dice.slice(medio.index + medio[0].length)}`.replace(/^[\s,]+|[\s,]+(?=[,.])/g, "").replace(/,\s*(?:y|and)\s+/i, ", ")); }
  if (nuevoDia) { datos.ultimo_dia = nuevoDia; dice = sinPunto(dice.replace(new RegExp(String.raw`[,.;]?\s*(?:(?:y|and)\s+)?(?:(?:mi|my|el|the)\s+)?${ULTIMO.source}`, "i"), "")); }
  return { datos: { ...datos, contenido: suma(hay, dice) || (nuevoDia ? "" : limpio) } };
}

/** The letter with what they told. Nothing they did not say, except which letter it is and the thanks at the end. */
export function cartaPropia(d: Datos, en: boolean): string {
  const l = frases(txt(d.contenido)), cierre = en ? "Thank you for your attention." : "Muchas gracias por su atención."; let abre = "";
  if (d.tipo === "renuncia") {
    // «Trabajo en Ferretería El Clavo como bodeguero»: the place first.
    const k = l.findIndex((x) => LUGAR_Y_PUESTO.test(x)), g = k >= 0 ? LUGAR_Y_PUESTO.exec(l[k])! : null; if (g) l[k] = `${en ? "I work as" : "Trabajo de"} ${sinPunto(g[2]).replace(/^\p{Lu}(?=\p{Ll})/u, (y) => y.toLowerCase())} ${en ? "at" : "en"} ${sinPunto(g[1])}`;
    const i = l.findIndex((x) => /^(?:(?:trabajo|laboro|soy|i\s+work|i\s+am|i['’]m)\s+)?(?:(?:de|como|as)\s+)?(?:(?:an?|una?|the)\s+)?[\p{Ll} ]{3,40}?\s+(?:en|at)\s+[^,]{2,60}$/iu.test(x));
    const m = i >= 0 ? /^(?:(?:trabajo|laboro|soy|i\s+work|i\s+am|i['’]m)\s+)?(?:(?:de|como|as)\s+)?(?:(?:an?|una?|the)\s+)?([\p{L} ]{3,40}?)\s+(?:en|at)\s+(.+)$/iu.exec(l[i]) : null;
    if (m) { l.splice(i, 1); const p = m[1].charAt(0).toLowerCase() + m[1].slice(1); abre = en ? `I am writing to resign from my position as ${p} at ${m[2]}.` : `Por este medio presento mi renuncia al puesto de ${p} en ${m[2]}.`; }
    else if (txt(d.empresa)) abre = en ? `I am writing to resign from my job at ${txt(d.empresa)}.` : `Por este medio presento mi renuncia a mi trabajo en ${txt(d.empresa)}.`;
    else abre = en ? "I am writing to resign from my job." : "Por este medio presento mi renuncia.";
    const dia = txt(d.ultimo_dia); if (dia) l.unshift(en ? `My last day of work will be ${dia}` : `Mi último día de trabajo será ${/^\d/.test(dia) ? "el " : ""}${dia}`);
  } else if (d.tipo === "recomendacion") {
    const n = /(?:[Ss]e\s+llama|(?:[Hh]is|[Hh]er|[Tt]heir)\s+name\s+is|[Rr]ecomiendo\s+a|I\s+recommend)\s+(\p{Lu}[\p{L}'’]+(?:\s+(?:de\s+|del\s+|la\s+)*\p{Lu}[\p{L}'’]+){0,3})/u.exec(txt(d.contenido))?.[1];
    if (n) { const j = l.findIndex((x) => new RegExp(`^(?:recomiendo a|i recommend) ${plano(n)}$`).test(plano(x))); if (j >= 0) l.splice(j, 1); }
    abre = n ? (en ? `I am writing to recommend ${n}.` : `Por este medio recomiendo a ${n}.`) : en ? "I am writing this letter of recommendation." : "Escribo esta carta de recomendación.";
  }
  return [abre, l.map((x) => `${mayuscula(x)}.`).join(" "), cierre].filter(Boolean).join("\n\n");
}
