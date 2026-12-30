import { definirFlujo, type Campo, type Datos, type Fila, type Lectura, type Reglas, type Texto2 } from "@/lib/asistente/flujos/tipos";
import type { ToolContext } from "@/lib/asistente/types";
import { campoDocumento, di, dicho, mayuscula, nombreTras, sinGritar, plano, sinPunto, txt, una, CORREO } from "./_comun";
import { DESCUENTO, PRECIO_VALIDO, SIN_EXTRAS, conOtraCantidad, conOtroPrecio, cantidadDicha, conPrecio, correoEn, enDolares, extrasDe, ivaDicho, leerLineas, lineaNombrada, enDias, montoYCuantos, lineasDichas, montosDe, notaDicha, precioDicho, soloTrabajo, telefonoEn, DIAS_RE, type Extras, type LineaC, conUnidadesGratis } from "./lineas";
import { condicionesDe, notaDeAdelanto, type Condiciones } from "./condiciones";
import { conPendiente } from "./pendiente";
import { esRegalo, telefonosDe, unidadesRegaladas, NO_SE_EL_NOMBRE } from "./de-quien";
import { leerCotizacion } from "./estado-cotizacion";
import { aclaracionDe, campoPorAclarar, campoCharla, campoSobran, campoSinLeer, cotizacionEntera } from "./entero";
import { QUITA, campoDichos, recordar } from "./lector";
import { OFRECE_COPIA, SIN_TRADUCIR, campoIdioma, campoLengua, campoTraduccion, chipsDeIdioma, conTraduccion, directaDe, enLengua, filaDeTraduccion, idiomaDe, lenguaDe, pasoDe, piezasDe, type Idioma } from "./idioma";
import { servidorDeDocumentos, suyo } from "./servidor";
import { campoCorreccion, campoCorrige, enVezDe, reemplazo, loQueEstaMal, seVuelveAPedir, sinCorregir, valorCorrecto } from "./correccion";
import { enCentavos, hablaDeColones, hablaDeDolares, sinMoneda, type Moneda } from "./moneda";
import { clasificarNombre, personaSola, presentacionSola } from "./nombres";
import { colones } from "@/lib/asistente/tools/negocio/_comun";
import { TELEFONO } from "@/lib/quote-ai";
import { QUOTE_MAX_CLIENT, QUOTE_MAX_DESCRIPTION, QUOTE_MAX_ITEMS, desgloseQuote, dineroDeQuote, quoteTotals, type QuoteItem, type QuoteTaxMode } from "@/lib/quotes";
import { sinTildes } from "@/lib/texto-fuente";

/**
 * LA COTIZACIÓN, HECHA EN LA CONVERSACIÓN (22-dic-2026). Pide lo mismo que el
 * formulario, muestra el total y, al confirmar, la guarda por la misma ruta
 * (/api/quotes: mismos permisos, límites y numeración) y entrega el PDF.
 */
const PEDIDO = /\b(?:cotizaci[oó]n(?:es)?|cotizar(?:le)?|cotice(?:le)?|presupuesto|proforma|quote|estimate)\b/i;
const DE_QUIEN = "(?:[Hh]er|[Hh]is|[Tt]he client'?s?) name is|[Cc]otizaci[oó]n a|[Pp]roforma a|para|pa|for|cliente(?: es)?|client(?: is)?|customer(?: is)?|a nombre de|[Cc]otizar(?:le)?\\s+al?";
const ORDEN = new RegExp(String.raw`^.*?${PEDIDO.source}\s*(?:de|por|of|que diga|with|con)?\s*[:,.]?\s*`, "i");
/** «Marta Solano, marta@…», «cotización para Marta Solano», where the work is asked: that is the client, not a line. */
const NOMBRE_PROPIO = /^\p{Lu}[\p{L}'.-]+(?: (?:(?:de|del|la|los|y|and|&) )*\p{Lu}[\p{L}'.-]+){0,4}$/u;
function soloCliente(t: string): string {
  const contacto = correoEn(t) || telefonoEn(t), para = /^\s*(?:(?:una? |a )?(?:cotizaci[oó]n|proforma|quote|estimate)\s+)?(?:es\s+|it's\s+)?(?:para|pa|for|a nombre de|(?:(?:el|la|the)\s+)?(?:client[ea]|client|customer)(?:\s+(?:es|is))?:?|(?:her|his|their|the) name is|family name(?: is)?)\s+/i;
  if ((!contacto && !para.test(t)) || montosDe(soloTrabajo(t)).length) return "";
  const nombre = una(t.replace(para, "").replace(CORREO, " ").replace(TELEFONO, " ").replace(/\b(?:whats?app|tel[eé]fono|tel|correo|email|phone)\b\s*:?/gi, " ").replace(/[,;|]+/g, " "), 120);
  return NOMBRE_PROPIO.test(nombre.replace(/^(?:don|do[ñn]a)\s+/i, "")) ? armarCliente(nombre, telefonoEn(t), correoEn(t)) : "";
}
const aFila = (l: LineaC): Fila => ({ descripcion: l.descripcion, cantidad: String(l.cantidad), ...(l.precio === null ? {} : { precio: String(l.precio) }), ...(l.precio === null && l.duda ? { duda: String(l.duda) } : {}) });

/** Las filas guardadas; una contestada en una sola frase («mano de obra 40 mil») se lee aquí. */
function filas(d: Datos): LineaC[] {
  const v = Array.isArray(d.lineas) ? (d.lineas as Fila[]) : [];
  return v.slice(0, QUOTE_MAX_ITEMS).flatMap((f): LineaC[] => {
    if (f.cantidad === undefined) return lineasDichas(f.descripcion ?? "").lineas;
    const cantidad = Number(f.cantidad), precio = f.precio === undefined ? null : Number(f.precio);
    return f.descripcion && cantidad > 0 && cantidad <= 9999 && (precio === null || (Number.isInteger(esUsd(d) ? Math.round(precio * 1e4) / 100 : precio) && precio >= 0)) ? [{ descripcion: f.descripcion.slice(0, QUOTE_MAX_DESCRIPTION), cantidad, precio, ...(precio === null && (esUsd(d) || Number.isInteger(Number(f.duda))) && Number(f.duda) > 0 ? { duda: Number(f.duda) } : {}) }] : [];
  }).slice(0, QUOTE_MAX_ITEMS);
}
/** The currency the person used; colones if they said none. */
const USD = { items: [{ description: "", quantity: 1, unit_price: 0, currency: "USD" as const }] };
const esUsd = (d: Datos) => d.moneda === "USD";
const dineroDe = (d: Datos, n: number, en = false) => (esUsd(d) ? dineroDeQuote(USD, Math.round(n * 100) / 100) : colones(n, en));
const claveDePrecio = (l: LineaC) => `precio_${sinTildes(l.descripcion).replace(/[^a-z0-9]+/g, "_").replace(/^_|_$/g, "").slice(0, 48)}`;
/** Las líneas con los precios que se contestaron aparte. */
const sinRebajar = (d: Datos): LineaC[] => filas(d).flatMap((l) => { const p = l.precio === null ? txt(d[claveDePrecio(l)]) : ""; const r = p ? conPrecio(l, p) : l; return r ? [r] : []; });
const sumaDe = (l: LineaC[]) => l.reduce((n, x) => n + x.cantidad * (x.precio ?? 0), 0);
/**
 * A discount has no line of its own in the document: with the person's yes it comes off the prices, and the note says how much. A
 * percentage comes off every price; an amount, off the largest work priced once. null = it does not fit.
 */
function rebajadas(l: LineaC[], de: string, usd = false): LineaC[] | null {
  const n = parseFloat(de); if (!(n > 0) || !l.length || l.some((x) => x.precio === null)) return null;
  const suya = /#(\d+)/.exec(de), propia = suya ? l[Number(suya[1])] : null;
  if (de.includes("%")) return n < 100 ? l.map((x) => (propia && x !== propia ? x : { ...x, precio: usd ? Math.round((x.precio ?? 0) * (100 - n)) / 100 : Math.round((x.precio ?? 0) * (1 - n / 100)) })) : null;
  if (propia && propia.cantidad === 1 && (propia.precio ?? 0) > n) return l.map((x) => (x === propia ? { ...x, precio: (x.precio ?? 0) - n } : x));
  const i = l.reduce((m, x, k) => (x.cantidad === 1 && (x.precio ?? 0) > n && (m < 0 || (x.precio ?? 0) > (l[m].precio ?? 0)) ? k : m), -1);
  return i < 0 ? null : l.map((x, k) => (k === i ? { ...x, precio: (x.precio ?? 0) - n } : x));
}
/** Las líneas con los precios que se contestaron aparte, y la rebaja ya aceptada. */
export const lineasDe = (d: Datos): LineaC[] => { const l = sinRebajar(d); return (d.rebaja === "si" ? rebajadas(l, txt(d.rebaja_de), esUsd(d)) : null) ?? l; };
const notaDeRebaja = (d: Datos): string => {
  const de = txt(d.rebaja_de), l = sinRebajar(d), r = d.rebaja === "si" ? rebajadas(l, de, esUsd(d)) : null;
  const en = d.idioma ? d.idioma === "en" : de.endsWith("en"), cuanto = dineroDe(d, sumaDe(l) - sumaDe(r ?? l), en), parte = de.includes("%") ? ` (${parseFloat(de)}${en ? "%" : " %"})` : "";
  return !r ? "" : en ? `Includes a discount of ${cuanto}${parte}.` : `Incluye un descuento de ${cuanto}${parte}.`;
};
const conLineas = (d: Datos, l: LineaC[]): Datos => {
  const nota = notaDeRebaja(d), e = extrasGuardados(d);
  return { ...Object.fromEntries(Object.entries(d).filter(([k]) => !k.startsWith("precio_") && k !== "rebaja" && k !== "rebaja_de")), ...(nota ? { extras: JSON.stringify({ ...e, notas: [e.notas, nota].filter(Boolean).join("\n") }) } : {}), lineas: l.slice(0, QUOTE_MAX_ITEMS).map(aFila) };
};

/** «Rosa Mora | 88887777 | rosa@correo.com» */
const clienteDe = (d: Datos) => { const [nombre = "", telefono = "", correo = ""] = txt(d.cliente).split("|").map((x) => x.trim()); return { nombre: una(nombre, QUOTE_MAX_CLIENT), telefono, correo }; };
const armarCliente = (nombre: string, telefono = "", correo = "") => (telefono || correo ? [sinGritar(nombre), telefono, correo].join(" | ").trim() : sinGritar(nombre));
function extrasGuardados(d: Datos): Extras {
  let e = SIN_EXTRAS;
  try { const x = JSON.parse(txt(d.extras) || "{}") as Partial<Extras>; e = { telefono: String(x.telefono ?? ""), correo: String(x.correo ?? ""), dias: Math.min(90, Math.max(1, Math.round(Number(x.dias)) || 15)), notas: String(x.notas ?? "").slice(0, 1000), ...(x.adelanto && Number(x.adelanto.n) > 0 ? { adelanto: x.adelanto } : {}) }; } catch { /* sin extras */ }
  const c = clienteDe(d), [telefono = "", correo = ""] = txt(d.contacto).split("|");
  return { ...e, telefono: telefono || e.telefono || c.telefono, correo: correo || e.correo || c.correo };
}
const notaDeSuAdelanto = (d: Datos, e: Extras): string => {
  if (!e.adelanto) return "";
  const hay = lineasDe(d), total = hay.length && hay.every((l) => l.precio !== null) ? totalesDe(d).total : null, en = d.idioma ? d.idioma === "en" : e.adelanto.en;
  return notaDeAdelanto(e.adelanto, total, esUsd(d), (n) => dineroDe(d, n, en), en);
};
export const extrasEn = (d: Datos): Extras => { const e = extrasGuardados(d), n = [notaDeRebaja(d), notaDeSuAdelanto(d, e)].filter(Boolean); return n.length ? { ...e, notas: [e.notas, ...n].filter(Boolean).join("\n") } : e; };
/** Deposit, validity and warranty cut out of a message and kept where they go. */
function conCondiciones(c: Condiciones, d: Datos): Datos {
  const e = extrasGuardados(d), { adelanto, ...sin } = e, queda = c.adelanto === null ? sin : { ...e, ...(c.adelanto ? { adelanto: c.adelanto } : {}) }; void adelanto;
  return { ...d, extras: JSON.stringify({ ...queda, dias: c.dias ?? e.dias, notas: [e.notas, ...c.notas].filter(Boolean).join("\n").slice(0, 1000) }) };
}
const telefonoBonito = (t: string) => t.replace(/^(\d{4})(\d{4})$/, "$1-$2");

/** The lines as the document keeps them: with their currency, and saying that nobody spoke of the IVA. */
const renglonesDe = (d: Datos): QuoteItem[] => lineasDe(d).map((l) => ({ description: l.descripcion, quantity: l.cantidad, unit_price: l.precio ?? 0, ...(esUsd(d) ? { currency: "USD" as const } : {}), ...(sinIvaDicho(d) ? { tax_unspecified: true as const } : {}) }));
/** The whole conversation was read and it never came up: it is not decided for them. */
const sinIvaDicho = (d: Datos) => !d.iva && !!d.charla;
const modoDe = (d: Datos): QuoteTaxMode => (sinIvaDicho(d) ? "exento" : ((txt(d.iva) || "incluido") as QuoteTaxMode));
export function totalesDe(d: Datos) {
  const tax_mode = modoDe(d), items = renglonesDe(d);
  return desgloseQuote({ ...quoteTotals(items, tax_mode), tax_mode, items });
}

function campoDePrecio(l: LineaC, usd = false): Campo {
  const dinero = (n: number) => (usd ? dineroDeQuote(USD, n) : colones(n));
  const de = l.descripcion;
  // «5 láminas, 70 mil»: each one or all of them changes the total, so it is asked.
  if (l.duda) {
    const m = l.duda;
    return {
      clave: claveDePrecio(l), tipo: "opcion", extraer: false, etiqueta: dicho(`Precio de ${de}`, `Price of ${de}`),
      pregunta: dicho(`${de}: ¿los ${dinero(m)} son por cada unidad o por las ${l.cantidad} juntas?`, `${de}: is ${dinero(m)} for each one or for all ${l.cantidad} together?`),
      opciones: [
        { id: String(m), es: `Cada unidad (${dinero(m * l.cantidad)} en total)`, en: `Each one (${dinero(m * l.cantidad)} in total)`, alias: ["cada una", "cada uno", "cada unidad", "por unidad", "por cada una", "la unidad", "each", "each one", "per unit", "apiece"] },
        { id: `=${m}`, es: `Todas juntas (${dinero(m)} en total)`, en: `All together (${dinero(m)} in total)`, alias: ["en total", "todas", "todos", "todas juntas", "por todas", "por todo", "juntas", "el total", "total", "all", "in total", "all together", "for all", "together"] },
      ],
      // Not answered: the amount they gave, for all of them, and the summary says so.
      porDefecto: () => `=${m}`,
      mostrar: () => "",
    };
  }
  return {
    clave: claveDePrecio(l), tipo: "texto", extraer: false, max: 40,
    etiqueta: dicho(`Precio de ${de}`, `Price of ${de}`),
    pregunta: l.cantidad !== 1 ? dicho(`¿Cuánto cobra por cada unidad de "${de}"? Son ${l.cantidad}.`, `How much do you charge per unit of "${de}"? There are ${l.cantidad}.`) : dicho(`¿Cuánto cobra por "${de}"?`, `How much do you charge for "${de}"?`),
    leer: (t) => precioDicho(t, l),
    validar: (v, d) => {
      const x = txt(v);
      if (x === "quitar") return filas(d).length > 1 ? null : dicho("Es el único trabajo de la cotización. ¿Cuánto cobra?", "It's the only work in the quote. How much do you charge?");
      if (PRECIO_VALIDO.test(x)) return null;
      if (x === "!dolares") return dicho("La cotización va en una sola moneda: colones. ¿Cuánto es en colones?", "The quote goes in a single currency: colones. How much is it in colones?");
      if (x === "!varios") return dicho("Vamos de uno en uno.", "One at a time.");
      if (x === "!alto") return dicho("Ese monto es demasiado alto. ¿Lo revisa?", "That amount is too high. Could you check it?");
      const corto = /^!corto(\d+)$/.exec(x)?.[1];
      if (corto) return dicho(`¿Son ${corto} mil? Escriba el monto completo, por ejemplo: ${corto} mil.`, `Do you mean ${corto} thousand? Write the full amount, for example: ${corto},000.`);
      return dicho('Necesito el precio para crear la cotización. Escríbalo así: 45 mil. Si no va, escriba "quitar".', 'I need the price to create the quote. Write it like this: 45,000. If it does not belong, type "remove".');
    },
    mostrar: () => "",
    paraElModelo: `Precio en colones de ${de}`,
  };
}

export const SIN_DESCUENTO = dicho('La cotización no lleva descuentos aparte. Dígame el precio ya rebajado del trabajo, por ejemplo: "la mano de obra es 35 mil".', 'The quote has no separate discounts. Tell me the reduced price of the work, for example: "labor is 35,000".');
/** The client's phone and e-mail, dictated: they do not go through the model. */
const campoContacto: Campo = { clave: "contacto", tipo: "texto", generado: true, extraer: false, max: 160, etiqueta: dicho("", ""), pregunta: dicho("", ""), mostrar: () => "" };
/** Never asked. If the person gives it, it goes only where the document has a place for it. */
const campoCedula: Campo = { clave: "cedula", tipo: "texto", generado: true, extraer: false, max: 20, etiqueta: dicho("Cédula del cliente", "Client's ID"), pregunta: dicho("¿Cuál es la cédula?", "What is the ID number?"), mostrar: (v) => txt(v).replace(/^(\d)(\d{4})(\d{4})$/, "$1-$2-$3").replace(/^(\d)(\d{3})(\d{6})$/, "$1-$2-$3"), validar: (v) => (/^\d{8,15}$/.test(txt(v)) ? null : dicho("Revise el número de cédula.", "Check the ID number.")) };
const NUMEROS: Record<string, number> = { dos: 2, tres: 3, cuatro: 4, cinco: 5, seis: 6, siete: 7, ocho: 8, nueve: 9, diez: 10, once: 11, doce: 12, trece: 13, catorce: 14, quince: 15, dieciseis: 16, veinte: 20, veinticinco: 25, treinta: 30, cuarenta: 40, cincuenta: 50, sesenta: 60, setenta: 70, ochenta: 80, noventa: 90, thirteen: 13, fourteen: 14, fifteen: 15, twenty: 20, thirty: 30, forty: 40, fifty: 50, sixty: 60, seventy: 70, eighty: 80, ninety: 90, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10, eleven: 11, twelve: 12 };
/** «Bueno vea, es que yo le voy a hacer una mesa a un señor y le voy a cobrar ochenta mil»: the work and its price, told out loud. */
const YA_HECHO = /^(\s*(?:(?:bueno|vea|mire|diay|pues|yo|ok|so|well|i)[\s,.:]+)*)(?:les?\s+hic(?:e|imos)|hic(?:e|imos)|made|built|did)\s+/iu;
const CONTADO = /^\s*(?:(?:bueno|vea|mire|diay|mae|pues|es\s+que|yo|a\s+ver|resulta\s+que|ok|so|well|look|see|i)[\s,.:]+)*(?:les?\s+)?(?:voy\s+a|vamos\s+a|tengo\s+que|i['’]?m\s+(?:going\s+to|gonna)|(?:am\s+)?going\s+to|i['’]?ll|will)\s+(?:a?[hs]?[aá]?cer(?:le|les)?|hac[eé]r(?:le|les)?|build|make|do)\s+(?=\p{L}|\d)(.{3,80}?)(?:\s+(?:a|para|for)\s+(?:un|una|mi|a|my|the)\s+(?:se[ñn]ora?|client[ea]|vecin[oa]|muchach[oa]|don|do[ñn]a|client|customer|guy|lady|man|woman|neighbou?r))?\s*(?:,|\s(?:y|and|pero|but)\s)+\s*(?:(?:les?|i['’]?ll|i['’]?m|i)\s+)?(?:(?:voy|vamos)\s+a\s+cobrar(?:les?)?|(?:estoy\s+)?cobrando|cobro|cobrar[eé]|cobrar[ií]a|(?:going\s+to\s+)?charg(?:e|ing))\s+(?:(?:him|her|them)\s+)?(?:(?:como|unos|about)\s+)?(\S.{0,60}?)\s*$/iu;
/** «Bueno vea es que yo le voy a hacer una mesa a un señor y le voy a cobrar ochenta mil»: the table and its price. */
const sinRodeos = (t: string) => t.replace(/^\s*(?:(?:bueno|vea|mire|diay|es\s+que|resulta\s+que|ok|so|well|look|the\s+thing\s+is)[\s,.]+)+/iu, "")
  .replace(/^\s*(?:yo\s+)?(?:(?:le|les|se\s+l[eo])\s+)?(?:voy|vamos)\s+a\s+(?:h?a[csz]er(?:l[eo]s?)?)\s+(?=\p{L}{2})/iu, "").replace(/^\s*i['’]?m\s+(?:going\s+to|gonna)\s+(?:make|do|build)\s+(?=\p{L}{2})/iu, "")
  .replace(/(?:\s+(?:a|para)\s+(?:un|una)\s+(?:se[ñn]or[a]?|client[ea]|muchach[oa]|vecin[oa]))?\s*,?\s+(?:y\s+)?(?:(?:le|les|se\s+l[oa]s?)\s+)?(?:voy|vamos)\s+a\s+(?:cobrar|dejar)(?:le|les)?\s+(?:en\s+)?(?=[₡$\d]|\p{L}+\s+(?:mil|y)\b)/giu, " a ").replace(/\s*,?\s+(?:and\s+)?i['’]?(?:m\s+(?:going\s+to|gonna)|ll)\s+charge\s+(?:him\s+|her\s+|them\s+)?(?=[$₡\d])/giu, " for ");
const HAGO = /^[\s,.]*(?:(?:yo\s+)?(?:hago|hacemos|me\s+dedico\s+a|nos\s+dedicamos\s+a)|(?:i|we)\s+do)\s+(?=\p{L}{3})(\p{L})/iu, MAYOR = (_x: string, l: string) => l.toUpperCase();
/** «Necesito cambiar tres somas»: the work is «Cambiar 3 tomas». */
const contado = (t: string): string => {
  const x = t.replace(YA_HECHO, (y: string, a: string) => (/\b(?:cobr|charg)/i.test(t) ? `${a}voy a hacer ` : y)), m = CONTADO.exec(x);
  return m ? `${mayuscula(m[1])} ${m[2]}` : t;
};
export const trabajoDictado = (t: string) => contado(t).replace(/\bsomas\b/gi, "tomas")
  .replace(new RegExp(`(?<![\\p{L}])(?<!(?:veinte|treinta|cuarenta|cincuenta|sesenta|setenta|ochenta|noventa) y )(?<!(?:twenty|thirty|forty|fifty|sixty|seventy|eighty|ninety)[ -])(?<!(?:ciento|cientos|quinientos|hundred|thousand|hundred and) )(${Object.keys(NUMEROS).join("|")})(?=\\s+(?!mil(?:es)?\\b|cient|millon|thousand|hundred|de\\b|of\\b|y\\b|and\\b|por\\b|o\\b|or\\b|punto|dot)\\p{L}{3,}s\\b)`, "giu"), (x) => String(NUMEROS[x.toLowerCase()]))
  .replace(/^\s*(?:(?:hola|buenas|hi|hello)[,.\s]+)?(?:yo\s+)?(?:necesito|ocupo|quiero|hay que|tengo que|voy a|i need to|i have to|i want to|i'm going to|we need to)\s+(?!cotiz|hacer|un[ao]?\b|quote|make|a\b|an\b)(\p{L})(?=\p{L}{2})/iu, (_x, l: string) => l.toUpperCase())
  // «Hago rótulos»: the work is «Rótulos».
  .replace(HAGO, MAYOR);
/** Who charges talking about themselves: nothing there is the client's. */
const DE_SI = /(?<!\p{L})(?:soy|somos|me llamo|de parte de|mi (?:negocio|empresa|taller|nombre|tel[eé]fono|n[uú]mero|celular|cel|whats?app|correo)|my (?:business|company|shop|name|phone|number|cell|whats?app|e-?mail)|i am|i['’]m|we are)(?!\p{L})/iu;
const INICIO = String.raw`(?:^|[,;.]\s*|\s+(?:y|and)\s+|\s+)`, FIN = String.raw`(?=\s*(?:[,;.\n]|$|\s(?:y|and|con|with|whats{0,1}app|tel|cel|correo|su|her|his|the|phone|e-{0,1}mail)(?!\p{L})))`;
const SE_LLAMA = new RegExp(String.raw`${INICIO}(?:(?:el|su|the|his|her|their)\s+(?:nombre|name)(?:\s+(?:del?|of)\s+(?:la\s+|the\s+)?(?:cliente|clienta|client|customer))?(?:\s+completo)?\s+(?:es|is)|(?:(?:el|la|the)\s+)?(?:cliente|clienta|client|customer)\s+(?:es|is|se\s+llama)|(?:cliente|clienta|client|customer)\s*:|(?<!(?:negocio|empresa|taller|local)\s)se\s+llama)\s+(?:(?:uh|um|eh|ah)[\s,]+)*((?:(?:don|do[ñn]a|sra?\.?|mrs?\.?|ms\.?)\s+)?\p{L}[\p{L}'’&-]*(?:\s+(?!(?:y|and|con|with|whats{0,1}app|tel\p{L}*|cel\p{L}*|correo|phone|e-{0,1}mail|su|n[uú]mero)(?!\p{L}))\p{L}[\p{L}'’.&-]*){0,5})${FIN}`, "iu");
const TELEFONO_DICHO = new RegExp(String.raw`${INICIO}(?:(?:el|su|la|the|his|her|their)\s+)?(?:(?:n[uú]mero|number)(?:\s+de)?\s+)?(?:whats{0,1}app|tel[eé]fono|tel\.?|cel(?:ular)?\.?|n[uú]mero|phone(?:\s+number)?|cell(?:\s?phone)?|number)(?:\s+(?:es|is|del?\s+(?:cliente|clienta|[eé]l|ella)|number|n[uú]mero|el))*\s*:?\s*(?:\+?506[\s-]?)?([2-8]\d{3})[\s-]?(\d{4})(?!\d)`, "iu");
const CORREO_DICHO = new RegExp(String.raw`${INICIO}(?:(?:(?:el|su|the|his|her|their)\s+)?(?:correo(?:\s+electr[oó]nico)?|e-?mail)(?:\s+(?:es|is|address|del?\s+(?:cliente|clienta|[eé]l|ella)))*\s*:?\s*)?(${CORREO.source})`, "iu");
const NO_ES_PERSONA = /^(?:una?|unos|de|del|el|la|los|las|muy|mi|mis|nuev[oa]|a|an|the|from|my|new|que|quien|para|for)\s|^(?:para|nuev[oa]|new|muy)$/i;
/** Where a name stops in a dictation with no commas: «doña Flor Umaña se me olvidaba», «Trevor Nakamura in Escazu um rewiring…». */
const NO_SIGUE = /^(?:se|me|que|no|ya|porque|pero|es|son|para|le|les|lo|vive|in|at|and|um|uh|eh|ah|so|y|en|the|for|who|is|queria|quiere|ocupa|necesita|wants|needs|pintar|cambiar|instalar|hacer|arreglar|reparar|limpiar|poner|rewiring|painting|installing|un|una|con|a)$/i;
function soloElNombre(m: RegExpExecArray | null): RegExpExecArray | null {
  if (!m) return null;
  const w = m[1]!.split(/\s+/), trato = /^(?:don|do[ñn]a|sra?\.?|mrs?\.?|ms\.?)$/i.test(w[0]!) ? 1 : 0;
  // Voice typing often capitalizes only the first word: the name goes on until a word that is not part of one.
  let k = trato + 1;
  while (k < w.length && !NO_SIGUE.test(w[k]!)) k++;
  if (k >= w.length) return m;
  const nombre = w.slice(0, k).join(" "), corta = m[0].indexOf(m[1]!) + nombre.length;
  return Object.assign([m[0].slice(0, corta), nombre] as unknown as RegExpExecArray, { index: m.index, input: m.input });
}
/** «El nombre es Carlos Mora, WhatsApp es 88888888, correo…»: what is the client's, and the message without it. */
export function clienteDictado(t: string): { nombre: string; telefono: string; correo: string; resto: string } {
  let resto = t, nombre = "", telefono = "", correo = "";
  const fuera = (m: RegExpExecArray) => { resto = `${resto.slice(0, m.index)}, ${resto.slice(m.index + m[0].length)}`; };
  const n = soloElNombre(SE_LLAMA.exec(resto));
  // «No sé cómo se llama, póngalo sin nombre» names nobody.
  if (n && !NO_ES_PERSONA.test(n[1]) && !/\bno (?:se|sabemos) como\b/.test(plano(t))) { nombre = n[1].trim().replace(/(^|\s)(\p{Ll})(?=\p{L}{2})/gu, (x, a: string, b: string) => a + b.toUpperCase()).replace(/ (De|Del|La|Las|Los)(?= )/g, (x) => x.toLowerCase()); fuera(n); }
  if (!DE_SI.test(t)) {
    const p = TELEFONO_DICHO.exec(resto); if (p) { telefono = p[1] + p[2]; fuera(p); }
    // An address on its own is the answer to «who is it for»; with the client's name or phone it is theirs.
    const c = CORREO_DICHO.exec(resto); if (c && (nombre || telefono || /correo|mail/i.test(c[0].replace(c[1], "")))) { correo = c[1].toLowerCase(); fuera(c); }
  }
  // «Soy de Pisos Barva, 8888 1202, la clienta es Marcela, 8888 1201»: the second one is hers, and goes out with her name.
  if (!telefono && nombre) { const suyo = telefonosDe(t, nombre, []).cliente, p = suyo ? new RegExp(String.raw`(?:\+?506[\s-]?)?${suyo.slice(0, 4)}[\s-]?${suyo.slice(4)}(?!\d)`).exec(resto) : null; if (p) { telefono = suyo; fuera(p); } }
  return { nombre, telefono, correo, resto: resto.replace(/(?:\s*[,;])+(\s*[,;.])/g, "$1").replace(/^[\s,;.]+|[\s,;]+$/g, "").replace(/\s+/g, " ") };
}
const deTodos = directaDe({ conCedula: true });
const PARA_QUIEN = /^\s*(?:(?:y|and|ah|ok|no\s+m[aá]s|nada\s+m[aá]s|apunte\s+que|nothing\s+else)[\s,]+|[^,;.\d]{0,30}\b(?:apunte|anote)\s+que\s+)*(?:(?:es|va|it['’]?s|it\s+is|this\s+is|the\s+quote\s+is|la\s+cotizaci[oó]n\s+es)\s+)?(?:para|pa|for|(?:(?:el|la|the)\s+)?(?:client[ea]|client|customer|student)(?:\s+name)?(?:\s+(?:es|is|se\s+llama))?:?|a\s+nombre\s+de)\s+(.{2,80}?)\s*[.!]*$/iu;
/** «Para Maureen», «for the Parkers». */
const UNO_SOLO = /^(?:(?:the\s+)\p{Lu}\p{Ll}+s|(?!(?:Navidad|Christmas|Monday|Friday|Saturday|Sunday|Lunes|Viernes|S[aá]bado|Domingo|Enero|Febrero|Marzo|Abril|Mayo|Junio|Julio|Agosto|Setiembre|Septiembre|Octubre|Noviembre|Diciembre)$)\p{Lu}\p{Ll}{2,})$/u;
/** «Sorry, make that $950»: another price, not another work. */
const EN_VEZ = /^\s*(?:(?:no|sorry|actually|wait|oops|perd[oó]n|mejor|ah)[\s,.]+)*(?:make\s+(?:that|it)|c[aá]mbielo\s+a|que\s+sean?)\s+(\$?\s*\d[\d.,]*(?:\s*(?:mil|thousand))?)(?:\s+(?:colones|d[oó]lares|dollars))?\s*[.!]*$/iu;
/** «Sí, agrego otro»: nothing to note yet. */
const OTRO_MAS = /^(?:(?:si|yes|ok)[ ,]+)?(?:agrego|agregar|quiero agregar|add)\s+(?:otro|otra|another)(?:\s+one)?$/;
const MONTO_Y_SI = /^\W*(?:(?:si|yes)[\s,]+[₡$]?\s*\d[\d.,]*(?:\s*(?:mil|thousand|k))?(?:\s+colones)?|[₡$]?\s*\d[\d.,]*(?:\s*(?:mil|thousand|k))?(?:\s+colones)?[\s,]+(?:si|yes))\W*$/;
/** Said where something else was being asked: who the quote is for, or an amount with a yes and no work to put it on. */
function aparte(texto: string, d: Datos, donde: { campo: string | null }): { datos: Datos; aviso: Texto2 } | null {
  const hay = lineasDe(d);
  // «Es para don Gerardo de la ferretería», before any work: the client, never a work to price.
  const antesDeTodo = !hay.length && donde.campo === "lineas" ? /^\s*(?:es\s+)?para\s+((?:don|do[ñn]a)\s+\p{Lu}\p{L}+(?:\s+\p{Lu}\p{L}+)?)(?:\s+(?:de|del)\s+[^,;.\d]{3,30})?\s*[.!]*$/iu.exec(texto)?.[1] : "";
  if (antesDeTodo) return { datos: { ...d, cliente: sinGritar(antesDeTodo) }, aviso: dicho(`Anotado el cliente: ${antesDeTodo}.`, `Client noted: ${antesDeTodo}.`) };
  if (!hay.length || donde.campo?.startsWith("precio_") || donde.campo === "rebaja") return null;
  if (OTRO_MAS.test(plano(texto))) return { datos: d, aviso: dicho("Dígame el trabajo y cuánto cobra.", "Tell me the work and how much you charge.") };
  // «Nota que no incluye llavines», with a change still pending: it is the note, not an answer to that question.
  const anotar = donde.campo === "pendiente" && /^\s*(?:nota|note)\b/i.test(texto) ? notaDicha(texto).nota : "";
  if (anotar) { const e = extrasGuardados(d); return { datos: { ...d, extras: JSON.stringify({ ...e, notas: [e.notas, anotar].filter(Boolean).join("\n").slice(0, 1000) }) }, aviso: dicho(`Anotado en la nota: ${anotar}`, `Added to the note: ${anotar}`) }; }
  const otro = EN_VEZ.exec(texto)?.[1];
  if (otro) {
    const suelto = Number(otro.replace(/[$\s,]/g, "")), n = montosDe(otro.replace("$", ""))[0] ?? (esUsd(d) || suelto >= 500 ? suelto : 0);
    if (hay.length === 1 && n && (esUsd(d) || !otro.includes("$"))) return { datos: conLineas(d, [{ ...hay[0], precio: n }]), aviso: dicho(`Cambié el precio: ${enUnaLinea(conLineas(d, [{ ...hay[0], precio: n }]))}.`, `I changed the price: ${enUnaLinea(conLineas(d, [{ ...hay[0], precio: n }]))}.`) };
    return { datos: d, aviso: dicho(`¿De cuál trabajo es ese precio? Tengo: ${enUnaLinea(d)}.`, `Which work is that price for? I have: ${enUnaLinea(d)}.`) };
  }
  if (MONTO_Y_SI.test(plano(texto))) return { datos: d, aviso: dicho(`No cambié ningún precio. Ahora va así: ${enUnaLinea(d)}. Si ese monto es el precio de un trabajo, dígamelo con su nombre, por ejemplo: "${hay[0].descripcion} a ${sinPunto(texto.replace(/[\s,]*\bs[ií]\b[\s,]*/i, " ").trim())}".`, `I did not change any price. For now it is: ${enUnaLinea(d)}. If that amount is the price of a work, tell me with its name, for example: "${hay[0].descripcion} at ${sinPunto(texto.replace(/[\s,]*\byes\b[\s,]*/i, " ").trim())}".`) };
  if (!donde.campo?.startsWith("lineas") && donde.campo !== "pendiente") return null;
  // After «para», a name that could also be a trade («John Miller», «Susan Parker») is a name.
  const dice = PARA_QUIEN.exec(texto)?.[1], nombre = paraEse(dice ?? texto.trim().replace(/^(?:(?:no|y|ah|ok)[\s,.]+)+(?=(?:don|do[ñn]a)\s)/iu, "")) || (dice && clasificarNombre(dice) === "duda" ? sinGritar(sinPunto(dice)) : "") || (dice && UNO_SOLO.test(sinPunto(dice)) ? sinPunto(dice) : "");
  // After a unit went free, a name alone is taken by the rules (round 24).
  if (!nombre || montosDe(texto).length || !dice && !clienteDe(d).nombre && hay.some((l) => l.precio === 0)) return null;
  const c = clienteDe(d);
  if (dice || /^(?:don|do[ñn]a|se[ñn]ora?|sra?\.?|mrs?\.?|ms\.?)\s/i.test(nombre)) return { datos: { ...d, cliente: armarCliente(nombre, c.telefono, c.correo) }, aviso: dicho(`Anotado el cliente: ${nombre}.`, `Client noted: ${nombre}.`) };
  return c.nombre ? null : { datos: d, aviso: dicho(`¿"${nombre}" es el cliente? Escriba "para ${nombre}". Si es un trabajo, dígame cuánto cobra.`, `Is "${nombre}" the client? Type "for ${nombre}". If it is a work, tell me how much you charge.`) };
}
/** What the rules read by themselves in a message of the quote; the rest of it goes on as always. */
function dictadoDeCotizacion(texto: string, d0: Datos, ctx: ToolContext, donde: { campo: string | null; hecho: boolean }): { datos: Datos; aviso?: Texto2; texto?: string } | null {
  const r = deTodos(texto, d0, ctx, donde); if (r && r.texto === undefined) return r;
  // Without the model, the conditions are read here and only the rest goes on.
  const cond = ctx.ia ? null : condicionesDe(r?.texto ?? texto, ctx.today.date);
  if (cond) {
    const datos = conCondiciones(cond, r?.datos ?? d0);
    if (!cond.resto) return { datos, aviso: loQueCambio(d0, datos) };
    return dictadoDeCotizacion(cond.resto, datos, ctx, donde) ?? { datos, texto: cond.resto };
  }
  const d = r?.datos ?? d0, t = r?.texto ?? texto; if (/\?\s*$/.test(t)) return r;
  const suelto = ctx.ia ? null : aparte(t, d, donde); if (suelto) return suelto;
  const c = clienteDictado(t), hay = c.nombre || c.telefono || c.correo, antes = txt(d.contacto).split("|"), datos: Datos = { ...d };
  // «Y el teléfono es…», from who already said their own name and business and not their phone: it may be theirs, so the whole reading decides.
  if (c.telefono && !c.nombre && txt(d.quien) && !/tel\. /.test(txt(d.quien)) && !/\b(?:su|suyo|cliente|clienta|client|customer|his|her|their|de (?:el|ella))\b/.test(plano(t))) return r;
  if (c.telefono) {
    const de = telefonosDe(t, c.nombre || txt(d.cliente).split("|")[0], txt(d.quien).split(/,\s*/).filter((x) => !/\d/.test(x)));
    // Theirs, or given next to another name: it is not the client's just because the client is who the quote is for.
    if (de.propio === c.telefono || ctx.ia && de.cliente !== c.telefono && !c.nombre && /(?<=\p{L}[\s,.]+)\p{Lu}\p{Ll}{2}/u.test(c.resto)) return r;
  }
  if (c.nombre) datos.cliente = c.nombre;
  if (c.telefono || c.correo) datos.contacto = `${c.telefono || antes[0] || ""}|${c.correo || antes[1] || ""}`;
  const suyo = hay ? c.resto : t, resto = filas(d).length ? suyo : `${!donde.campo && !PEDIDO.test(suyo) && contado(suyo) !== suyo ? dicho("Cotización: ", "Quote: ")[ctx.locale] : ""}${trabajoDictado(suyo)}`;
  if (hay && !/\p{L}{3}/u.test(resto)) {
    const e = extrasEn(datos), es = [c.nombre, c.telefono && `WhatsApp ${telefonoBonito(e.telefono)}`, c.correo].filter(Boolean).join("; ");
    return { datos, aviso: dicho(`Anotado: ${es}.`, `Noted: ${es}.`) };
  }
  return r || hay || resto !== texto ? { datos, texto: resto } : null;
}

/** The texts of the document that can be in another language. */
const enDocumento = (d: Datos, f: (s: string) => string) => ({ trabajos: lineasDe(d).map((l) => ({ ...l, descripcion: f(l.descripcion) })), notas: extrasEn(d).notas.split("\n").map((n) => (n.trim() ? f(n) : n)).join("\n") });
const piezasDeCotizacion = (d: Datos) => piezasDe((f) => enDocumento(d, f));
const desdeDe = (d: Datos, ctx: ToolContext): Idioma => (d.lengua === "en" || d.lengua === "es" ? d.lengua : ctx.locale);
const lineas: Campo = {
  clave: "lineas", tipo: "grupo", max: QUOTE_MAX_ITEMS, conOtros: true,
  etiqueta: dicho("Trabajos", "Work"),
  pregunta: dicho("¿Qué trabajo va a cotizar y cuánto cobra?", "What work are you quoting and how much do you charge?"),
  // A line without its price: the price is the next question.
  sigue: (l) => l.some((x) => !x.precio),
  aviso: (t) => (DESCUENTO.test(t) ? SIN_DESCUENTO : null),
  otra: dicho("¿Agrega otro trabajo o material?", "Do you want to add more work or materials?"),
  campos: [{
    clave: "descripcion", tipo: "texto", max: 400, etiqueta: dicho("Trabajo", "Work"),
    pregunta: dicho("¿Qué trabajo va a cotizar y cuánto cobra? Puede decirme todo junto, por ejemplo: 3 tomas a 15 mil cada una y mano de obra 40 mil.", "What work are you quoting and how much do you charge? You can tell me everything at once, for example: 3 outlets at 15,000 each and labor 40,000."),
    validar: (v) => (lineasDichas(txt(v)).lineas.some((l) => !/^(Otro trabajo|Trabajo)$/.test(l.descripcion)) ? null : dicho("Dígame también qué trabajo es, por ejemplo: revisar el tablero, 25 mil.", "Tell me what the work is too, for example: check the panel, 25,000.")),
  }],
  desvio: (t) => { const cliente = soloCliente(t); return cliente ? { datos: { cliente } } : null; },
  leer: async (t, ctx) => { if (/\?\s*$/.test(t)) return null; const l = await leerLineas(t.replace(/^\s*(?:y|and)\s+/i, ""), nombreTras(t, DE_QUIEN), ctx); return l.length ? l.map(aFila) : null; },
  // Solo del mensaje que pide la cotización; en los demás se contesta la pregunta o se corrige.
  extraer: async (t, ctx) => {
    const dicta = contado(t); if (!PEDIDO.test(t) && dicta === t) return null;
    const cliente = nombreTras(t, DE_QUIEN), pedido = sinRodeos(dicta !== t ? dicta : notaDicha(t).resto.replace(ORDEN, "")).replace(HAGO, MAYOR).replace(/^\s*(?:una?|an?|este|this|the)?\s*(?:trabajo|job|brete|proyecto|project)\s*[,:]\s*/i, ""), trabajo = soloTrabajo(pedido, cliente);
    if (!/\p{L}{3}/u.test(trabajo) || /^(?:para |pa |for |a )?(?:un |una |mi |a |my |el |la )?(?:nuev[oa] |new )?(?:cliente|clienta|client|trabajo|job|customer|por favor|please|gracias)$/i.test(trabajo)) return null;
    const l = await leerLineas(pedido, cliente, ctx);
    return l.length ? l.map(aFila) : null;
  },
  mostrar: (_v, ctx, d) => verLineas(d, ctx),
};
/** The currency of the amounts, read from what the person wrote (`cotizacionEntera`). */
const campoMoneda: Campo = { clave: "moneda", tipo: "texto", generado: true, extraer: false, max: 3, etiqueta: dicho("", ""), pregunta: dicho("", ""), mostrar: () => "" };
/** The question that was not answered, in the summary until it is. */
const sinAclarar: Campo = { clave: "sin_aclarar", tipo: "texto", generado: true, extraer: false, max: 200, etiqueta: dicho("Falta aclarar", "Still to clarify"), pregunta: dicho("¿Qué quiere aclarar?", "What do you want to clarify?") };
/** Who charges, as they said it: it goes in the note of the document. */
const quien: Campo = { clave: "quien", tipo: "texto", generado: true, extraer: false, max: 200, etiqueta: dicho("Quien cotiza", "Quote from"), pregunta: dicho("¿Quién hace la cotización?", "Who is the quote from?") };
const verLineas = (d: Datos, ctx: Pick<ToolContext, "locale"> = { locale: "es" }) => lineasDe(d).map((l) => (l.precio === 0 ? `${l.descripcion}${l.cantidad === 1 ? "" : ` × ${l.cantidad}`}: ${di(ctx, "sin costo", "no charge")}` : l.precio === null ? (l.cantidad === 1 ? l.descripcion : `${l.descripcion} × ${l.cantidad}`) : l.cantidad === 1 ? `${l.descripcion}: ${dineroDe(d, l.precio ?? 0, ctx.locale === "en")}` : `${l.descripcion}: ${l.cantidad} × ${dineroDe(d, l.precio ?? 0, ctx.locale === "en")} = ${dineroDe(d, l.cantidad * (l.precio ?? 0), ctx.locale === "en")}`)).join("\n");

const NO_ES_CLIENTE = /\b(?:vigencia|validez|valid[ao]?|adelanto|anticipo|deposit|garantia|warranty|por ciento|percent)\b|\bya no(?: va)?$|^no[ ,]|^(?:lleva|incluye|includes|it includes|van|son|con) |^(?:no|nada|nadie|ningun[oa]?|si|yes|yep|none|nobody|no one|nope|n\/a|no (?:se|tengo|importa|gracias|name)|eso es todo|nada mas|that s all|that\'?s all|i don\'?t know)$|\bsin nombre\b|\bno (?:se|sabemos) (?:como se llama|(?:el|su) nombre)|\bpongal[oa]\b|^(?:si|if|cuando|when|que diga) |^(?:(?:el|la|los|las|the) )?(?:transporte|flete|materiales|mano de obra|instalacion|materials|labou?r|delivery)\b|^(?:looks? good|sounds good|that s it|that'?s it|ok|listo|termine|gracias|thanks?)\b|\b(?:gratis|for free|do (?:him|her|it)|mejor|actually|descuento|discount)\b/;
const cliente: Campo = {
  clave: "cliente", tipo: "texto", max: 240, alias: ["nombre", "nombre del cliente", "clienta", "name"], etiqueta: dicho("Cliente", "Client"),
  pregunta: dicho("¿Para quién es la cotización? Con el nombre basta. Si quiere, agregue el WhatsApp o el correo.", "Who is the quote for? The name is enough. You can add their WhatsApp or email."),
  leer: (t) => {
    // «…, yo soy Marvin Céspedes» is who charges.
    const nombre = una(sinPunto(t.replace(/\s*[,;.]\s*(?:y\s+)?(?:yo\s+soy|soy|de parte de|mi nombre es|i['’]?m|i am|my name is|this is)\s[\s\S]*$/iu, "").replace(CORREO, " ").replace(TELEFONO, " ").replace(/\b(?:whats?app|tel[eé]fono|correo|email|phone)\b\s*:?/gi, " ").replace(/\|/g, " ").replace(/^\s*(?:es\s+|it['’]?s\s+|it is\s+)?(?:para|pa|for|a nombre de|(?:(?:el|la|the)\s+)?(?:client[ea]|client|customer)(?:\s+(?:es|se llama|is|name is))?\s*:?|(?:(?:la\s+)?(?:mam[aá]|pap[aá]|se[ñn]ora?)\s+)?se llama|(?:her|his|their|the) name is|family name(?: is)?)\s+/i, "")).replace(/\s*[,;]\s*(?=[,;]|$)/g, ""), 80);
    return armarCliente(mayuscula(nombre), telefonoEn(t), correoEn(t));
  },
  extraer: (t) => nombreTras(t, DE_QUIEN) || null,
  // «Looks good», «one of the dogs is a puppy, do him for free» is nobody's name.
  validar: (v) => (/\p{L}{2}/u.test(txt(v).split("|")[0]) && !NO_ES_CLIENTE.test(plano(txt(v).split("|")[0])) ? null : dicho("¿Cómo se llama el cliente?", "What's the client's name?")),
  // Asked twice and there is no name: the document says so, and it can be finished.
  porDefecto: (_d, ctx) => di(ctx, "Cliente por confirmar", "Client to be confirmed"),
  mostrar: (_v, _ctx, d) => { const c = clienteDe(d), e = extrasEn(d); return [c.nombre, telefonoBonito(e.telefono), e.correo].filter(Boolean).join("\n"); },
};
/**
 * A change that was not applied stays here until the person says it another way or leaves it: the quote cannot be confirmed with
 * an old amount behind a «no me quedó claro».
 */
const campoSinAplicar: Campo = { clave: "sin_aplicar", tipo: "texto", generado: true, extraer: false, max: 600, etiqueta: dicho("", ""), pregunta: dicho("", ""), mostrar: () => "" };
const pendiente: Campo = {
  clave: "pendiente", tipo: "opcion", extraer: false, etiqueta: dicho("Cambio sin aplicar", "Change not applied"),
  aplica: (d) => !!d.sin_aplicar || !!dudosa(d),
  pregunta: (d) => dicho(!d.sin_aplicar ? `Revise el renglón "${dudosa(d)}": puede traer un regalo, un descuento o un adelanto que no apliqué. Por ahora va así: ${enUnaLinea(d)}. Dígame cómo debe quedar, o déjelo como está.` : `No apliqué este cambio: "${txt(d.sin_aplicar)}". ${filas(d).length ? `Por ahora va así: ${enUnaLinea(d)}. ` : ""}Dígamelo con el nombre del trabajo y el monto, o déjelo como está.`, !d.sin_aplicar ? `Check the line "${dudosa(d)}": it may carry a gift, a discount or a deposit that I did not apply. For now it is: ${enUnaLinea(d)}. Tell me how it should be, or leave it as it is.` : `I did not apply this change: "${txt(d.sin_aplicar)}". ${filas(d).length ? `For now it is: ${enUnaLinea(d)}. ` : ""}Tell me the name of the work and the amount, or leave it as it is.`),
  opciones: [{ id: "igual", es: "Dejarlo como está", en: "Leave it as it is", alias: ["dejelo asi", "dejelo como esta", "igual", "asi esta bien", "no importa", "olvidelo", "no", "ninguno", "leave it", "forget it", "it is fine", "as it is"] }],
  mostrar: () => "",
};
const campoRebajaDe: Campo = { clave: "rebaja_de", tipo: "texto", generado: true, extraer: false, max: 12, etiqueta: dicho("", ""), pregunta: dicho("", ""), validar: (v) => (/^\d{1,9}(?:\.\d+)?%?(?:#\d{1,2})?(?:en)?$/.test(txt(v)) ? null : dicho("Descuento no válido.", "Invalid discount.")), mostrar: () => "" };
const rebaja: Campo = {
  clave: "rebaja", tipo: "opcion", extraer: false, etiqueta: dicho("Descuento", "Discount"),
  // Only a clear yes or no: «les hago 15 mil de descuento», said again, is not «without a discount».
  leer: (t) => { const x = plano(sinPunto(t)); return /^(?:si|yes|dele|ok|okay|claro|correcto|sure|please|hagalo|asi esta bien|rebaj[ae]l[oa]|take it off)(?: (?:por favor|please|rebaj\w*|hagalo|gracias|take it off))*$/.test(x.replace(/,/g, "")) ? "si" : /^(?:no(?: (?:sin descuento|gracias|thanks|without a discount))?|sin descuento|dejel[oa](?: igual)?|without a discount)$/.test(x.replace(/,/g, "")) ? "no" : null; },
  aplica: (d) => { const l = sinRebajar(d); return !!d.rebaja_de && !!rebajadas(l, txt(d.rebaja_de), esUsd(d)); },
  pregunta: (d) => {
    const l = sinRebajar(d), r = rebajadas(l, txt(d.rebaja_de), esUsd(d)) ?? l, de = dineroDe(d, sumaDe(l)), a = dineroDe(d, sumaDe(r));
    const cual = r.filter((x, i) => x.precio !== l[i].precio), una_ = cual.length === 1 && l.length > 1 ? cual[0] : null;
    return dicho(`El documento no lleva el descuento en una línea aparte. Puedo rebajarlo ${una_ ? `de "${una_.descripcion}", que queda en ${dineroDe(d, una_.precio ?? 0)}` : "de los precios"}: de ${de} pasa a ${a}, y lo pongo en la nota. ¿Lo hago así?`, `The document has no separate line for a discount. I can take it off ${una_ ? `"${una_.descripcion}", which becomes ${dineroDe(d, una_.precio ?? 0)}` : "the prices"}: from ${de} to ${a}, and I say it in the note. Shall I?`);
  },
  opciones: [{ id: "si", es: "Sí, rebájelo", en: "Yes, take it off", alias: ["si", "yes", "dele", "ok", "claro", "correcto", "asi esta bien", "sure", "please", "si por favor", "hagalo"] }, { id: "no", es: "No, sin descuento", en: "No, without a discount", alias: ["no", "sin descuento", "dejelo igual", "no thanks"] }],
  mostrar: () => "",
};
const iva: Campo = {
  clave: "iva", tipo: "opcion", etiqueta: dicho("IVA", "VAT"),
  pregunta: dicho("¿Los precios ya incluyen el IVA?", "Do the prices already include VAT (IVA)?"),
  ayuda: dicho("El IVA es el impuesto de ventas, el 13 %. Si usted no lo cobra, elija \"Sin IVA\".", "VAT (IVA) is the sales tax, 13%. If you do not charge it, choose \"No VAT\"."),
  opciones: [
    { id: "incluido", es: "Ya lo incluyen", en: "Already included", alias: ["si", "yes", "incluido", "included", "ya incluyen iva"] },
    { id: "mas_iva", es: "Hay que sumarlo", en: "Add it on top", alias: ["mas iva", "plus tax", "no lo incluyen", "sumarlo"] },
    { id: "exento", es: "Sin IVA", en: "No VAT", alias: ["exento", "no tax", "no cobro iva", "no lleva"] },
  ],
  extraer: (t) => ivaDicho(t),
  // Only what says it: «no cobro IVA» is not «hay que sumarlo», and a bare «no» can be either.
  leer: (t) => {
    const x = plano(t).replace(/[.!,]+/g, " ").replace(/\s+/g, " ").trim(), o = (iva.opciones as { id: string; es: string; en: string; alias?: string[] }[]).find((y) => [y.id, y.es, y.en, ...(y.alias ?? [])].some((z) => plano(z) === x));
    return ivaDicho(t) ?? o?.id ?? (/^(?:si|yes|ya|claro|correcto)\b.{0,24}$/.test(x) && !/\bno\b/.test(x) ? "incluido" : /\b(?:sumarlo|sumar|sumele|agreguelo|agregarlo|aparte|on top|add it|se suma|mas)\b/.test(x) && !/\bno\b/.test(x) ? "mas_iva" : /\bno (?:lo |le |se )?(?:cobr\w*|llev\w*|pong\w*|charge)\b/.test(x) ? "exento" : null);
  },
  noEntendi: dicho("¿El IVA se suma aparte o esta cotización va sin IVA?", "Is VAT added on top, or does this quote go without VAT?"),
  // Ya se lee en las líneas del total.
  mostrar: () => "",
};
const extras: Campo = {
  clave: "extras", tipo: "texto", obligatorio: false, delModelo: false, max: 1600, etiqueta: dicho("Nota", "Note"),
  pregunta: (d) => { const c = extrasEn(d); return dicho(`¿Agrego algo más? Puede ser ${c.telefono ? "" : "el WhatsApp del cliente, "}una nota (garantía, plazo, forma de pago) o por cuántos días vale. Si no me dice, vale 15 días.`, `Anything else to add? It can be ${c.telefono ? "" : "the client's WhatsApp, "}a note (warranty, timing, payment) or how many days it is valid. If you don't say, it is valid for 15 days.`); },
  leer: (t, _ctx, d) => JSON.stringify(extrasDe(t, extrasGuardados(d))),
  // «25 mil», with a line still without its price: that is the price.
  desvio: (t, _ctx, d) => { const l = filas(d).find((x) => x.precio === null && !txt(d[claveDePrecio(x)])), p = l && /^\D{0,4}\d[\d.,]*\s*(?:mil|thousand|colones|k)?(?:\s+colones)?\W*$/i.test(t.trim()) ? precioDicho(t, l) : ""; return l && PRECIO_VALIDO.test(p) ? { datos: { [claveDePrecio(l)]: p } } : null; },
  extraer: (t) => { const telefono = telefonoEn(t), correo = correoEn(t), { nota: notas, resto } = notaDicha(t), dias = Number(DIAS_RE.exec(resto)?.[1] ?? 0); return PEDIDO.test(t) && (telefono || correo || dias || notas) ? JSON.stringify({ ...SIN_EXTRAS, telefono, correo, notas, ...(dias ? { dias } : {}) }) : null; },
  mostrar: (_v, _ctx, d) => extrasEn(d).notas,
};

/** Words said around a price, never the name of another work. */
const DEL_PRECIO = /^(?:mejor|perdon|precio|costo|total|todo|cada|unidad|unidades|colones|dolares|dollars|bucks|cantidad|serian|quedan?|cobro|mil|thousand|price|each|units|quantity|sorry|actually|instead|change|cuatro|cinco|seis|siete|ocho|nueve|diez|three|four|five|seven|eight|nine|there|they|are)$/;
/** The line it names; the only one there is, if it names nothing else («son 4», «mejor 430 mil»). */
const lineaDeQuien = (texto: string, hay: LineaC[]): number => {
  const i = lineaNombrada(texto, hay);
  return i >= 0 || hay.length !== 1 || (plano(texto).match(/[a-z]{4,}/g) ?? []).some((w) => !/^(?:mejor|perdon|precio|costo|total|todo|cada|unidad|colones|cantidad|serian|eran|cambi\w*|pong\w*|dej\w*|price|each|make|there|quantity|sorry|actually|instead|change|thousand|cuatro|cinco|seis|siete|ocho|nueve|diez|three|four|five|seven|eight|nine)$/.test(w)) ? i : 0;
};
/**
 * What changes the work already noted, at any question: «las puertas a 75 mil», «las llantas son 4», «cada bajante a 15 mil», a
 * discount. It is never left out in silence, and it is never taken as another line or as the price of one.
 */
/** «Va», «sí, así»: a yes to the summary, never a change that could not be applied. */
const VA_ASI = /^(?:(?:no thats it|no that s it|that s it|thats it|no that is all|no mas|nada mas|no eso es todo|va|ahora|si|ok|dale|dele|asi|eso|perfecto|correcto|fin|listo|yes|yep|good|fine|send it over|send it|perfect)[ ,.!]*)+$/;
/** «Los materiales del breaker quince mil», with its labour noted: another part of the work, never its new price. */
const esOtraParte = (texto: string, linea: LineaC): boolean => {
  const t = plano(texto), parte = /\b(?:materiales?|mano de obra|repuestos?|transporte|instalacion|materials?|labou?r|parts|installation)\b/.exec(t)?.[0];
  return !!parte && !plano(linea.descripcion).includes(parte.slice(0, 5)) && new RegExp(`^(?:(?:y|and|mas|tambien|also|plus) )?(?:(?:la|los|las|el|the) )?${parte}`).test(t);
};
export async function sobreLasLineas(texto: string, d: Datos, ctx: ToolContext, clave: string, soloAvisos = false): Promise<{ datos: Datos; aviso?: Texto2 } | null> {
  const t = plano(texto), hay = lineasDe(d);
  if (!hay.length || /\?\s*$/.test(texto) || VA_ASI.test(t)) return null;
  if (DESCUENTO.test(texto) && /\d/.test(t)) return { datos: d, aviso: SIN_DESCUENTO };
  if (/^(?:(?:son|es|por|para|los|las|the|all|todo|todos|todas|\d+) )*(?:junt[oa]s|en total|por todo|together|in total)$/.test(t)) return { datos: d, aviso: dicho(`Así lo tengo: ${verLineas(d).replace(/\n/g, "; ")}.`, `This is what I have: ${verLineas(d).replace(/\n/g, "; ")}.`) };
  if (/^(?:(?:ya|van?|precios?|es|son|with|plus) )*(?:con|with) (?:el )?(?:iva|impuestos?|tax|vat)$/.test(t)) return { datos: d, aviso: dicho("Dígame si el IVA ya va incluido en esos precios o hay que sumarlo.", "Tell me if VAT is already included in those prices or has to be added.") };
  const i = lineaNombrada(texto, hay), montos = montosDe(soloTrabajo(texto)), n = cantidadDicha(texto);
  if (hay.length > 1 && montos.length === 1 && /^(?:(?:mejor|no|dejel[oa]|dejemosl[oa]|serian?|make it|lets say) )*(?:todo|en total|el total|total|all|everything|the total)\b/.test(t)) return { datos: d, aviso: porTodo(verLineas(d).replace(/\n/g, "; ")) };
  if (soloAvisos) return null;
  // «Window cleaning, 12 windows at 5 each», with «Deep cleaning» noted: a word the line does not have, and nothing that points at it.
  if (i >= 0 && montos.length && clave.startsWith("lineas") && !/^(?:(?:no|perdon|mejor|sorry|actually) )*(?:el|la|los|las|the|cada|each|son|eran|es[eoa]s?|pong\w*|cambi\w*|change|make|there|it)\b/.test(t) && (t.match(/[a-z]{4,}/g) ?? []).some((w) => !DEL_PRECIO.test(w) && !plano(hay[i].descripcion).includes(w.slice(0, 5)))) return null;
  if (i >= 0 && montos.length && esOtraParte(texto, hay[i])) return null;
  if (i < 0 || montos.length > 1 || (!montos.length && !n) || t.split(" ").length > 12 || /^(?:y|mas|tambien|ademas|and|plus|also|otr[oa]s?|another|agreg\w*|add|quit\w*|remove|scratch|drop|take off) /.test(t)) return null;
  // «Puerta principal 90 mil» at «¿agrega otro?» is another line; «las puertas a 75 mil» and «cada puerta a 75 mil» are the one there is.
  if (montos.length && clave.startsWith("lineas") && !n && !/^(?:(?:no|perdon|mejor|sorry|actually) )*(?:el|la|los|las|the|cada|each|es[eoa]s?|pong\w*|cambi\w*|change) /.test(t)) return null;
  const nuevos = await corregirCotizacion(texto, d, ctx);
  return nuevos && lineasDe(nuevos).length <= hay.length ? { datos: nuevos } : null;
}

export const porTodo = (asi: string) => dicho(`Cada trabajo lleva su precio. Ahora tengo: ${asi}. Dígame cómo lo reparto, por ejemplo: "la mano de obra a 30 mil".`, `Each work has its own price. Right now I have: ${asi}. Tell me how to split it, for example: "labor at 30,000".`);
/** «La instalación 4 mil por ventana», after 14 windows: the new work is once for each one (ronda 134). */
function porCadaUno(texto: string, antes: Datos, ahora: Datos): Datos {
  const unidad = /\b(?:por|cada|per|each)\s+([a-z]{4,}?)(?:es|s)?\b/.exec(plano(texto))?.[1];
  if (!unidad) return ahora;
  const hay = lineasDe(antes), de = hay.find((l) => l.cantidad > 1 && plano(l.descripcion).includes(unidad)), l = lineasDe(ahora);
  return de && l.length > hay.length ? conLineas(ahora, l.map((x, i) => (i >= hay.length && x.cantidad === 1 ? { ...x, cantidad: de.cantidad } : x))) : ahora;
}
const enUnaLinea = (d: Datos) => verLineas(d).replace(/\n/g, "; ");
/** The message and how it left the lines: «déjelo como antes» is about them. */
const conDichos = (antes: Datos, ahora: Datos, texto: string): string => recordar(txt(antes.dichos), `"${una(texto, 240)}"${verLineas(antes) !== verLineas(ahora) ? ` → ${enUnaLinea(ahora).replace(/₡/g, "")}` : ""}`);
const IVA_DICHO: Record<string, Texto2> = { incluido: dicho("IVA ya incluido", "VAT already included"), mas_iva: dicho("IVA aparte, se suma al total", "VAT added on top"), exento: dicho("sin IVA", "no VAT") };
/** What this message changed, with the amounts: the person sees at once if something was read wrong. */
function loQueCambio(antes: Datos, ahora: Datos): Texto2 | undefined {
  const c = clienteDe(ahora), a = extrasEn(antes), e = extrasEn(ahora), partes = (en: boolean) => [
    ...(verLineas(antes) !== verLineas(ahora) ? [enUnaLinea(ahora)] : []),
    ...(c.nombre && c.nombre !== clienteDe(antes).nombre ? [`${en ? "client" : "cliente"}: ${c.nombre}`] : []),
    ...(e.telefono && e.telefono !== a.telefono ? [`WhatsApp ${telefonoBonito(e.telefono)}`] : []), ...(e.correo && e.correo !== a.correo ? [e.correo] : []),
    ...(ahora.iva && ahora.iva !== antes.iva ? [IVA_DICHO[txt(ahora.iva)][en ? "en" : "es"]] : []),
    ...(e.dias !== a.dias ? [en ? `valid for ${e.dias} days` : `vale por ${e.dias} días`] : []),
    ...(e.notas !== a.notas ? [`${en ? "note" : "nota"}: ${sinPunto(e.notas.split("\n").at(-1) ?? "")}`] : []),
  ];
  const es = partes(false), en = partes(true);
  return es.length ? dicho(`Anotado: ${es.join("; ")}.`, `Noted: ${en.join("; ")}.`) : undefined;
}
const EN_COLONES = dicho("La cotización va en una sola moneda. Dígame ese monto en la misma moneda de los demás.", "The quote goes in a single currency. Tell me that amount in the same currency as the others.");
async function leerCambio(texto: string, { datos: d, pregunta, clave }: { datos: Datos; pregunta: string; clave?: string }, ctx: ToolContext): Promise<Lectura | null> {
  // «Mentira, son 46»: how people here take something back. What follows is the change.
  texto = enDias(texto).replace(/^\s*(?:mentiras?|me equivoqu[eé])[,.:;\s]+(?=\S)/i, "");
  const hay = lineasDe(d), quien = clienteDe(d), e = extrasEn(d);
  const asiVa = () => dicho(`Así va: ${enUnaLinea(d)}.`, `This is what I have: ${enUnaLinea(d)}.`);
  const queda = (x0: Datos, aviso?: Texto2): Lectura => { const x = porCadaUno(texto, d, x0); const datos: Datos = { ...x, dichos: conDichos(d, x, texto) }; if (clave === "pendiente" && (verLineas(x) !== verLineas(d) || x.iva !== d.iva || x.rebaja_de !== d.rebaja_de)) { delete datos.sin_aplicar; delete datos.pendiente; } return { datos, aviso: aviso ?? loQueCambio(d, x) ?? (hay.length ? asiVa() : undefined) }; };
  // Not applied, and it is settled before anything else.
  const sinAplicar = (x: Datos, aviso?: Texto2): Lectura => { const { pendiente: _, ...resto } = x; void _; return { avanza: true, datos: { ...resto, sin_aplicar: una(texto, 200), dichos: recordar(txt(x.dichos), `"${una(texto, 240)}" (no se aplicó)`) }, aviso: aviso ?? dicho("", "") }; };
  if (enDolares(texto)) {
    if (hay.length) return sinAplicar(d, EN_COLONES);
    // The work stays, without the amount.
    const sin = una(texto.replace(/(?:us\$|\$)\s*\d[\d.,]*|\d[\d.,]*\s*(?:mil\s*)?(?:d[oó]lares|dollars|usd|\$|bucks)/gi, " "), 400), x = /\p{L}{3}/u.test(sin) && !enDolares(sin) ? await leerCambio(sin, { datos: d, pregunta, clave }, ctx) : null;
    return x && filas(x.datos).length ? { ...x, aviso: EN_COLONES } : { datos: d, aviso: EN_COLONES };
  }
  // «Marta Leiva 8811 2233»: the client, with nothing about the work.
  const contacto = telefonoEn(texto) || correoEn(texto), deQuien = contacto ? una(sinPunto(texto.replace(CORREO, " ").replace(TELEFONO, " ").replace(/^\s*(?:es\s+)?(?:para|for|cliente:?|client:?)\s+/i, "").replace(/\b(?:whats?app|tel[eé]fono|tel|correo|email|phone|su|el|n[uú]mero|es|is|the|number|del cliente)\b\s*:?/gi, " ").replace(/[,;|]+/g, " ")), 80) : "";
  if (contacto && !/\d/.test(deQuien) && deQuien.split(" ").length <= 4 && (deQuien || quien.nombre) && (!deQuien || NOMBRE_PROPIO.test(deQuien) || clave === "cliente")) return queda({ ...d, cliente: armarCliente(mayuscula(deQuien) || quien.nombre, telefonoEn(texto) || quien.telefono, correoEn(texto) || quien.correo) });
  const r = await leerCotizacion(texto, { lineas: hay, cliente: quien.nombre, iva: (txt(d.iva) || "") as QuoteTaxMode | "", dias: e.dias, nota: e.notas }, txt(d.dichos), pregunta, clave?.startsWith("precio_") ? "precio" : clave ?? "", ctx);
  const nadaClaro = (): Lectura => sinAplicar(d);
  if (!r) {
    // Without the model, the rules change a line that is there; what they do not understand is not added as another one.
    if (!hay.length) return null;
    if (hay.length && VA_ASI.test(plano(texto))) return !clave || clave === "extras" || clave === "lineas" ? { datos: d, listo: true } : null;
    const siempre = await sobreLasLineas(texto, d, ctx, clave ?? "", true); if (siempre) return siempre.aviso && siempre.datos === d && /\d/.test(texto) ? sinAplicar(d, siempre.aviso) : siempre;
    const nuevos = await corregirCotizacion(texto, d, { ...ctx, ia: undefined }); if (nuevos) return { avanza: verLineas(nuevos) === verLineas(d), ...queda(nuevos) };
    const t = plano(texto), otra = clave === "lineas" && montosDe(soloTrabajo(texto)).length > 0 && lineaNombrada(texto, hay) < 0 && !QUITA.test(t) && !/^(?:actually|en realidad|perdon|sorry|son|eran|a|en|por) /.test(t);
    return otra || clave === "extras" || clave?.startsWith("precio_") || clave === "cliente" && !/\d/.test(t) ? null : nadaClaro();
  }
  if (r.via === "otra_cosa") return hay.length && montosDe(texto).length ? sinAplicar(d) : { datos: d, otra: true };
  if ((r.via === "listo" || r.via === "no_sabe") && !hay.length) return { datos: d, aviso: dicho("", "") };
  if (r.via === "listo") return !clave || clave === "extras" || clave === "lineas" ? { datos: d, listo: true } : { datos: d, aviso: asiVa() };
  if (r.via === "no_sabe") return clave === "extras" ? { datos: d, noSabe: true } : clave === "iva" ? { datos: d, aviso: iva.ayuda } : clave?.startsWith("precio_") ? null : { datos: d, aviso: asiVa() };
  if (r.via === "por_todo") return sinAplicar(d, porTodo(enUnaLinea(d)));
  if (r.via === "no_claro") {
    if (!hay.length) return null;
    const modo = ivaDicho(texto); if (modo && !/\d/.test(texto)) return queda({ ...d, iva: modo });
    return nadaClaro();
  }
  const iguales = JSON.stringify(r.lineas) === JSON.stringify(hay);
  let nuevo: Datos = iguales || !r.lineas.length ? { ...d } : conLineas(d, r.lineas);
  const telefono = telefonoEn(texto), correo = correoEn(texto);
  if (r.cliente || ((telefono || correo) && quien.nombre)) nuevo = { ...nuevo, cliente: armarCliente(r.cliente ?? quien.nombre, telefono || quien.telefono, correo || quien.correo) };
  if (r.iva) nuevo.iva = r.iva;
  if (r.nota || r.dias || (telefono || correo) && !quien.nombre && !r.cliente) { const x = extrasGuardados(nuevo); nuevo.extras = JSON.stringify({ ...x, telefono: telefono || x.telefono, correo: correo || x.correo, notas: r.nota ? [x.notas, `${sinPunto(r.nota)}.`].filter(Boolean).join("\n").slice(0, 1000) : x.notas, dias: r.dias ?? x.dias }); }
  if (r.rebaja) {
    const de = "porcentaje" in r.rebaja ? `${r.rebaja.porcentaje}%` : String(r.rebaja.monto), base = nuevo.rebaja ? conLineas(nuevo, lineasDe(nuevo)) : nuevo;
    // With a price still missing it is asked once they are all there.
    if (!lineasDe(base).some((l) => l.precio === null) && !rebajadas(lineasDe(base), de)) return sinAplicar(base, SIN_DESCUENTO);
    const cual = de.includes("%") ? -1 : lineaNombrada(texto, lineasDe(base));
    const con = { ...base, rebaja_de: `${de}${cual >= 0 ? `#${cual}` : ""}${ctx.locale === "es" ? "" : "en"}` };
    return { avanza: true, datos: queda(con).datos, aviso: loQueCambio(d, con) };
  }
  if (DESCUENTO.test(texto) && iguales) return sinAplicar(nuevo, SIN_DESCUENTO);
  if (clave === "iva" && iguales && verLineas(nuevo) === verLineas(d) && !r.iva && !r.cliente && !r.nota && !r.dias) return queda(nuevo, iva.noEntendi);
  // It says an amount and nothing changed: not in silence.
  if (iguales && hay.length && clave !== "extras" && montosDe(soloTrabajo(texto)).length && !r.cliente && !r.iva && !r.nota && !r.dias) return sinAplicar(nuevo);
  return { avanza: !!(r.cliente || r.iva || r.nota || r.dias), ...queda(nuevo) };
}
/** The reader takes every message; a tapped option, a plain price or a plain name does not need it. */
const paraElLector = (texto: string, clave: string, d: Datos): boolean => {
  const t = plano(texto);
  if (clave === "pendiente" && !/\d/.test(t) && t.split(" ").length <= 5 && /^(?:dej\w*|igual|asi|no|olvid\w*|ningun\w*|leave|forget|it|as)\b/.test(t)) return false;
  if (/\?\s*$/.test(texto) && !/\d/.test(t)) return false;
  // What starts the quote: only if it already says some work.
  if (!clave && !filas(d).length) return /[a-z]{3}/.test(plano(texto.replace(ORDEN, "")).replace(/\b(?:un|una|mi|a|my|el|la|para|pa|for|nuev[oa]|new|cliente|clienta|client|customer|trabajo|job|por favor|please|gracias|quote|estimate|cotizacion|proforma|hacer|quiero|ocupo|necesito|make|need|want)\b/g, " "));
  // «Make it 200» where a price is asked: that is the price.
  if (clave.startsWith("precio_")) {
    const l = filas(d).find((x) => claveDePrecio(x) === clave);
    if (l?.duda && /^(?:por |en |for |la |el )?(?:cada\b.*|tod[oa]s?\b.*|total|unidad|junt[oa]s|each.*|all.*|together|in total)$/.test(t) && !/\d{2}/.test(t.replace(/\(.*?\)|\bl[oa]s \d+/g, ""))) return false;
    if (!l?.duda && /^\D{0,14}\d[\d.,]*\s*(?:mil|thousand|colones|k)?(?: (?:cada un[oa]|each|en total|colones))?$/.test(t)) return false;
  }
  if (clave === "iva" && t.split(" ").length <= 4 && (!!ivaDicho(texto) || (iva.opciones as readonly { es: string; en: string; alias?: string[] }[]).some((o) => [o.es, o.en, ...(o.alias ?? [])].map(plano).includes(t)))) return false;
  if (clave === "rebaja" && /^(?:si|no|yes|dele|ok|claro|correcto|sure|hagalo|rebaj\w*|sin descuento|dejel\w*)\b/.test(t) && t.split(" ").length <= 5 && !/\d/.test(t)) return false;
  if (clave === "cliente" && !/[\d,;:]/.test(t) && t.split(" ").length <= 5 && (NOMBRE_PROPIO.test(texto.trim().replace(/^(?:a|para|for|es para|don|doña|dona)\s+/i, "")) || /^(?:(?:a|para|es para) )?(?:don|dona) [a-z]+(?: [a-z]+)?$/.test(t)) && !/\b(?:quit\w*|borr\w*|elimin\w*|saqu\w*|agreg\w*|anad\w*|pong\w*|cambi\w*|son|eran?|solo|mejor|no|tambien|ademas|iva|tax|remove|delete|add|change|only|not|also|make|instead|y|and)\b/.test(t)) return false;
  return true;
};

/** A change said in free words, in the currency it was said in. */
export async function corregirCotizacion(texto: string, d: Datos, ctx: ToolContext): Promise<Datos | null> {
  const m = enCentavos(texto, esUsd(d)); if (!m.usd.length) return corregirEnColones(texto, d, ctx);
  if (m.duda.length) return null;
  const r = await corregirEnColones(m.texto, enCentavosDe(d), { ...ctx, ia: undefined });
  return r && conMonedas(r, conSuMoneda(lineasDe(r), m.usd, d));
}
const EQUIVOCADO = /^\s*(?:(?:no|perd[oó]n|disculpe|sorry|oops|wait)[\s,.]+)*(?:(?:wrong|not\s+the\s+right)\s+(?:client|customer|name)|(?:ese\s+no\s+es\s+)?(?:(?:el|la)\s+)?(?:client[ea]|nombre)(?:\s+(?:est[aá]\s+)?(?:equivocad[oa]|mal|incorrect[oa]))?)[\s,.:;]+(?:(?:the\s+(?:client|name)\s+is|it['’]?s|es|is|se\s+llama)\s+)?(\p{Lu}[\p{L}'’.-]+(?:\s+\p{L}[\p{L}'’.-]*){0,5})\s*[.!]*\s*$/iu;
const cuantosDice = (x: string): number | null => { const m = /^\s*(?:(\d{1,3})(?![\d.,]*\d|\s*(?:mil|%))|(\p{L}+))(?=\s|$)/u.exec(x); return !m ? null : m[1] ? Number(m[1]) : NUMEROS[plano(m[2])] && !/^\s*mil/i.test(x.slice(m[0].length)) ? NUMEROS[plano(m[2])] : null; };
/** «Eran seis ventanas, no cinco», «no eran 80 mil, eran 90 mil», «no es Brad Cole, es Brad Coleman»: what was there says which one it is. */
function vezEnLineas(texto: string, hay: LineaC[], cliente: string): { cliente: string } | { lineas: LineaC[] } | null {
  const otro = EQUIVOCADO.exec(texto)?.[1]; if (otro && !/\d/.test(otro) && /^(?:\p{Lu}|don|do)/u.test(otro)) return { cliente: mayuscula(otro) };
  const v = enVezDe(texto); if (!v) return null;
  const a = cuantosDice(v.era), b = cuantosDice(v.es), pone = (i: number, l: LineaC) => ({ lineas: hay.map((x, k) => (k === i ? l : x)) }), nombrada = lineaNombrada(`${v.es} ${v.era}`, hay);
  if (a && b) {
    const van = hay.flatMap((l, i) => (l.cantidad === a || l.cantidad === 1 && cuantosDice(l.descripcion.replace(/^\D*?(?=\d)/, "")) === a ? [i] : [])), i = nombrada >= 0 ? nombrada : van.length === 1 ? van[0] : -1;
    if (i >= 0 && van.includes(i)) return pone(i, conOtraCantidad(hay[i], b));
    // «It was 45, not 40», in a quote in dollars: the price.
    const valen = hay.flatMap((l, k) => (l.precio === a ? [k] : [])), p = nombrada >= 0 ? nombrada : valen.length === 1 ? valen[0] : -1;
    return !van.length && valen.includes(p) ? pone(p, { ...hay[p], precio: b }) : null;
  }
  const pa = montosDe(v.era), pb = montosDe(v.es);
  if (pa.length === 1 && pb.length === 1) { const van = hay.flatMap((l, i) => (l.precio === pa[0] ? [i] : [])), i = nombrada >= 0 ? nombrada : van.length === 1 ? van[0] : -1; return i >= 0 && van.includes(i) ? pone(i, { ...hay[i], precio: pb[0] }) : null; }
  if (/\d/.test(v.era + v.es)) return null;
  const nombre = cliente && reemplazo(cliente, v.era, v.es); if (nombre) return { cliente: nombre };
  const van = hay.flatMap((l, i) => { const x = reemplazo(l.descripcion, v.era, v.es); return x ? [{ i, x }] : []; }); return van.length === 1 ? pone(van[0].i, { ...hay[van[0].i], descripcion: van[0].x.slice(0, QUOTE_MAX_DESCRIPTION) }) : null;
}
async function corregirEnColones(texto: string, d: Datos, ctx: ToolContext): Promise<Datos | null> {
  texto = enDias(texto).replace(/^\s*(?:mentiras?|me equivoqu[eé])[,.:;\s]+(?=\S)/i, "");
  const t = plano(texto), hay = lineasDe(d), quien = clienteDe(d), montos = montosDe(soloTrabajo(texto, quien.nombre)), e = extrasGuardados(d);
  const poner = (x: Extras): Datos => ({ ...d, extras: JSON.stringify(x) });
  const nota = /\b(nota|note|garantia|warranty|plazo|forma de pago|adelanto|deposit)\b/.test(t), contacto = telefonoEn(texto) || correoEn(texto);
  // «Ponga el cielo raso en 55 mil» changes the price of a line that is there; it does not add another.
  const cambiaPrecio = montos.length === 1 && /^(?:(?:y|mejor|no) )*(?:pong|dej|put|make)\w*\s/.test(t) && (/ (?:en|a|at) \S*\d/.test(t) && lineaNombrada(texto, hay) >= 0
    // «Ponga 200 mil», with one work: its price.
    || hay.length === 1 && !(t.replace(/^(?:(?:y|mejor|no) )*\S+/, " ").match(/[a-z]{3,}/g) ?? []).some((w) => !/^(?:mil|colones|dolares|dollars|bucks|usd|mejor|total|todo|cada|una|uno|por|favor|please|instead|each|that|thousand|hundred|precio|price)$/.test(w)));
  if (!cambiaPrecio && /^(y )?(agreg|sum|anad|inclu|pong|add|also|include)\w*\s/.test(t) && !nota && !contacto && !ivaDicho(texto) && !DIAS_RE.test(texto)) {
    const mas = await leerLineas(texto.replace(/^\s*(?:y\s+)?\S+\s+(?:tambi[eé]n\s+|also\s+)?(?:(?:una?|otra|another|a)\s+(?:l[ií]nea|line)\s*(?:de|of|for|:)?\s*|(?:trabajo|work)\s*:\s*)?/i, ""), quien.nombre, ctx);
    return mas.length && hay.length + mas.length <= QUOTE_MAX_ITEMS ? conLineas(d, [...hay, ...mas]) : null;
  }
  // «Y una puerta en 25 mil»: one more line, not a new price for the one there is.
  if (/^(?:y|mas|tambien|ademas|and|plus|also) (?:una?|otr[oa]s?|unos|unas|\d+|an?|la|el|las|los)\s/.test(t) && montos.length && lineaNombrada(texto, hay) < 0) {
    const mas = await leerLineas(texto.replace(/^\s*(?:y|m[aá]s|tambi[eé]n|adem[aá]s|and|plus|also)\s+/i, ""), quien.nombre, ctx);
    return mas.length && hay.length + mas.length <= QUOTE_MAX_ITEMS ? conLineas(d, [...hay, ...mas]) : null;
  }
  const vez = vezEnLineas(texto, hay, quien.nombre); if (vez) return "cliente" in vez ? { ...d, cliente: armarCliente(vez.cliente, quien.telefono, quien.correo) } : conLineas(d, vez.lineas);
  if (/^(?:(?:por favor|please|actually|mejor|no) )*(?:quit|elimin|borr|saqu|remov|delet|take (?:off|out|away)|leave out|get rid of|cross out|scratch|drop)\w*/.test(t)) {
    if (/\b(notas?|notes?)\b/.test(t)) return poner({ ...e, notas: "" });
    if (/\b(telefono|whatsapp|phone|correo|email)\b/.test(t)) { const tel = !/\b(correo|email)\b/.test(t); return { ...poner({ ...e, ...(tel ? { telefono: "" } : { correo: "" }) }), cliente: armarCliente(quien.nombre, tel ? "" : quien.telefono, tel ? quien.correo : "") }; }
    const i = lineaNombrada(texto, hay);
    return i >= 0 && hay.length > 1 ? conLineas(d, hay.filter((_, k) => k !== i)) : null;
  }
  const otro = /\b(?:el cliente|la clienta|the client|el nombre|the name|cliente|client)\b(?:\s+(?:es|is|se llama|por|a|to|now is))+\s*:?\s+(.{2,120})$/i.exec(texto)?.[1];
  if (otro && !montos.length) { const v = cliente.leer!(otro, ctx, d) as string; return cliente.validar!(v, d, ctx) ? null : { ...d, cliente: v }; }
  if (montos.length === 1) {
    const i = lineaDeQuien(texto, hay), n = cantidadDicha(texto), modo = ivaDicho(texto);
    if (i >= 0 && esOtraParte(texto, hay[i])) { const mas = await leerLineas(texto, quien.nombre, ctx); return mas.length && hay.length + mas.length <= QUOTE_MAX_ITEMS ? conLineas(d, [...hay, ...mas]) : null; }
    return i >= 0 ? { ...conLineas(d, hay.map((l, k) => (k === i ? conOtroPrecio(l, texto, montos[0], n) : l))), ...(modo ? { iva: modo } : {}) } : null;
  }
  if (montos.length > 1) return null;
  const n = cantidadDicha(texto);
  if (n) { const i = lineaDeQuien(texto, hay); return i >= 0 && hay[i].precio === null && !/\b(?:son|eran|serian|seran|are|were)\b/.test(t) ? null : i >= 0 ? conLineas(d, hay.map((l, k) => (k === i ? conOtraCantidad(l, n) : l))) : null; }
  const modo = ivaDicho(texto);
  if (modo) return { ...d, iva: modo };
  if (nota || contacto || /\d{1,2}\s*(d[ií]as|days)\b/i.test(texto)) {
    const x = extrasDe(texto.replace(/^\s*(?:y\s+)?(?:agregue|agregar|ponga|poner|a[ñn]ada|incluya|add|include|cambie|change)\s+(?:que\s+|la\s+|el\s+|una\s+|the\s+|a\s+)?/i, ""), e);
    return poner(nota ? x : { ...x, notas: e.notas });
  }
  return null;
}

/** A line with the currency its amount was said in; null = it was not said. */
type ConMoneda = LineaC & { moneda: Moneda | null };
const enCentavosDe = (d: Datos): Datos => { if (!esUsd(d)) return d; const { moneda: _, ...x } = conLineas(d, lineasDe(d)); void _; return { ...x, lineas: lineasDe(d).map((l) => aFila(l.precio === null ? l : { ...l, precio: Math.round(l.precio * 100) })) }; };
/** The lines read in cents, each one back in its currency. An amount that was already there keeps the one it had. */
function conSuMoneda(l: LineaC[], usd: number[], d: Datos): ConMoneda[] {
  const libres = [...usd], antes = new Set(esUsd(d) ? lineasDe(d).map((x) => Math.round((x.precio ?? -1) * 100)) : []);
  return l.map((x) => { const i = x.precio === null ? -1 : libres.indexOf(x.precio); if (i >= 0 || x.precio !== null && antes.has(x.precio)) return { ...x, precio: x.precio! / 100, moneda: "USD" }; return { ...x, moneda: "CRC" }; });
}
/** One currency: the lines of the quote. Two, or one that was not said: they wait for the answer, and nothing is added up. */
function conMonedas(d: Datos, l: ConMoneda[], tras = trasElPrecio(d)): Datos {
  const con = l.filter((x) => x.precio), monedas = [...new Set(con.map((x) => x.moneda))], { moneda: _, montos: __, ...x } = d; void _; void __;
  if (monedas.length > 1 || monedas[0] === null) { const { lineas: ___, ...y } = conLineas(x, []); void ___; return { ...y, montos: JSON.stringify({ l: l.slice(0, QUOTE_MAX_ITEMS), ...(tras ? { tras } : {}) }) }; }
  return { ...conLineas(x, l), ...(monedas[0] === "USD" ? { moneda: "USD" } : {}) };
}
/** It came up when a price was asked: the list of works was already closed. */
const trasElPrecio = (d: Datos) => /"tras":true\}$/.test(txt(d.montos));
function montosDichos(d: Datos): ConMoneda[] {
  try {
    const { l } = JSON.parse(txt(d.montos) || "{}") as { l: ConMoneda[] };
    return Array.isArray(l) ? l.slice(0, QUOTE_MAX_ITEMS).map((x) => ({ descripcion: una(String(x.descripcion), QUOTE_MAX_DESCRIPTION), cantidad: Math.min(9999, Math.max(0.01, Number(x.cantidad) || 1)), precio: x.precio === null || !Number.isFinite(Number(x.precio)) ? null : Math.max(0, Number(x.precio)), moneda: x.moneda === "USD" || x.moneda === "CRC" ? x.moneda : null })) : [];
  } catch { return []; }
}
/** «$45, 6 visits», before saying the work: it waits for the work. */
const campoMontoSuelto: Campo = { clave: "monto_suelto", tipo: "texto", generado: true, extraer: false, max: 120, etiqueta: dicho("", ""), pregunta: dicho("", ""), mostrar: () => "" };
const campoMontos: Campo = { clave: "montos", tipo: "texto", generado: true, extraer: false, max: 4900, etiqueta: dicho("", ""), pregunta: dicho("", ""), mostrar: () => "" };
const dineroEn = (n: number, m: Moneda | null, en: boolean) => (m === "USD" ? dineroDeQuote(USD, n) : m === "CRC" ? colones(n, en) : String(n));
/** Said without a currency, or in two: it is asked, never converted. */
const monedaDe: Campo = {
  clave: "moneda_de", tipo: "texto", extraer: false, max: 200, etiqueta: dicho("Moneda de los precios", "Currency of the prices"), aplica: (d) => montosDichos(d).length > 0, leer: () => null, mostrar: () => "",
  pregunta: (d) => {
    const l = montosDichos(d), sin = l.find((x) => x.precio && x.moneda === null), dos = (en: boolean) => l.filter((x) => x.precio).map((x) => `${x.descripcion} ${dineroEn(x.precio!, x.moneda, en)}`).join(", ");
    if (sin) { const n = sin.precio!, c = n < 1000 ? n * 1000 : n; return dicho(`¿Esos montos son en dólares o en colones? Por ejemplo, "${sin.descripcion}": ¿${dineroDeQuote(USD, n)} o ${colones(c)}?`, `Are those amounts in dollars or in colones? For example, "${sin.descripcion}": ${dineroDeQuote(USD, n)} or ${colones(c, true)}?`); }
    const otra = l.filter((x) => x.precio && x.moneda === "USD").map((x) => x.descripcion).join(", "), una_ = l.filter((x) => x.precio && x.moneda === "CRC").map((x) => x.descripcion).join(", ");
    return dicho(`La cotización va en una sola moneda y tengo dos: ${dos(false)}. ¿Cuánto es "${otra}" en colones? Si la quiere en dólares, dígame cuánto es "${una_}" en dólares.`, `The quote goes in a single currency and I have two: ${dos(true)}. How much is "${una_}" in dollars? If you want it in colones, tell me how much "${otra}" is in colones.`);
  },
  sugerencias: (d) => (montosDichos(d as Datos).some((x) => x.precio && x.moneda === null) ? [dicho("Dólares", "Dollars"), dicho("Colones", "Colones")] : []),
  noEntendi: dicho("Dígame la moneda o el monto, por ejemplo: 25 mil colones, o 50 dólares.", "Tell me the currency or the amount, for example: 25,000 colones, or 50 dollars."),
};
/** The answer to `monedaDe`. */
function enUnaMoneda(texto: string, d: Datos): Datos | null {
  const l = montosDichos(d), t = plano(texto), dol = hablaDeDolares(texto), col = hablaDeColones(texto);
  if (l.some((x) => x.precio && x.moneda === null)) {
    if (dol === col || /\d/.test(t.replace(/\b\d+ (?:mil|dolares|dollars)\b|[$₡]\s*\d[\d.,]*|\d[\d.,]*\s*colones/g, ""))) return null;
    return conMonedas(d, l.map((x) => (x.precio && x.moneda === null ? { ...x, moneda: dol ? "USD" : "CRC", precio: !dol && x.precio < 1000 ? x.precio * 1000 : x.precio } : x)));
  }
  const m = enCentavos(texto), montos = montosDe(soloTrabajo(m.texto));
  // «En dólares»: the others are asked one by one, in that currency.
  if (!montos.length) return dol === col ? null : { ...conLineas(sinMontos(d), l.map((x) => (x.precio && x.moneda !== (dol ? "USD" : "CRC") ? { ...x, precio: null } : x))), ...(dol ? { moneda: "USD" } : {}) };
  if (montos.length > 1 || m.duda.length) return null;
  const cual: Moneda = m.usd.length ? "USD" : "CRC", otras = l.filter((x) => x.precio && x.moneda !== cual), n = lineaNombrada(texto, l), va = n >= 0 ? l[n] : otras.length === 1 ? otras[0] : null;
  return va ? conMonedas(d, l.map((x) => (x === va ? { ...conOtroPrecio(x, m.texto, montos[0], null), moneda: cual } : x)).map((x) => (x.moneda === "USD" && m.usd.includes(x.precio ?? -1) ? { ...x, precio: x.precio! / 100 } : x))) : null;
}
const sinMontos = (d: Datos): Datos => { const { montos: _, moneda_de: __, moneda: ___, ...x } = d; void _; void __; void ___; return x; };
/** A discount with its amount, for the question that asks before taking it off. */
const CONDICIONADO = /\b(?:si (?:paga|pagan|cancela)|if (?:paid|you pay|they pay)|por pago|pago de contado|de contado|cash)\b/;
function descuentoDicho(texto: string, d: Datos, l: LineaC[], en: boolean): string {
  const t = plano(texto); if (!(DESCUENTO.test(texto) || /\d[\d.,]*\s*(?:%|percent|dollars|colones)?\s*off\b|\brebaj\w*/.test(t)) || CONDICIONADO.test(t)) return "";
  const p = /(\d{1,2}(?:[.,]\d+)?)\s*(?:%|por ciento|percent)/.exec(t)?.[1]; if (p) {
    // «15% off the hours only»: off that work and no other; when which one cannot be told, nothing comes off (ronda 134).
    let de = "";
    if (l.length > 1 && /\b(?:only|solo|solamente)\b/.test(t)) {
      const varios = l.filter((x) => x.cantidad > 1), i = /\b(?:hours?|horas?)\b/.test(t) && varios.length === 1 ? l.indexOf(varios[0]) : lineaNombrada(texto, l);
      if (i < 0) return "";
      de = `#${i}`;
    }
    return `${p.replace(",", ".")}%${de}${en ? "en" : ""}`;
  }
  const m = enCentavos(texto, esUsd(d)), n = montosDe(m.texto); if (n.length !== 1 || m.usd.length > 0 !== esUsd(d)) return "";
  const i = lineaNombrada(texto, l); return `${esUsd(d) ? n[0] / 100 : n[0]}${i >= 0 ? `#${i}` : ""}${en ? "en" : ""}`;
}
/** The works of a message that also says a discount. It is offered on the work it names; if that work cannot be told, it stays to be settled. */
function conDescuentoAparte(texto: string, en: boolean): { lineas: LineaC[]; datos: Datos } | null {
  if (!DESCUENTO.test(texto) || CONDICIONADO.test(plano(texto))) return null;
  const cifras = texto.replace(/\b(cinco|diez|quince|veinte|veinticinco|treinta|cincuenta|five|ten|fifteen|twenty)\s+(?=por ciento|percent|%)/giu, (_x, n: string) => `${({ cinco: 5, five: 5, diez: 10, ten: 10, quince: 15, fifteen: 15, veinte: 20, twenty: 20, veinticinco: 25, treinta: 30, cincuenta: 50 } as Record<string, number>)[n.toLowerCase()]} `);
  const m = /(?:[,;]\s*|\s+)(?:(?:y|and|con|with|pero|but)\s+)?(?:(?:h[aá]gale|hagale|le\s+(?:hago|doy|pongo|aplico)|hago|doy|give\s+(?:them|him|her))\s+)?(?:(?:un|a|an)\s+)?(\d{1,2})\s*(?:%|por\s+ciento|percent)\s+(?:de\s+)?(?:descuento|rebaja|discount)(?:\s+(?:(?:solo|s[oó]lo|solamente|only)\s+)?(?:a|al|en|on|off|to|sobre)\s+(?:(?:el|la|los|las|the)\s+)?([^,;.]+?))?(?=\s*(?:[,;.]|$|\s(?:y|and)\s))/iu.exec(cifras);
  if (!m) return null;
  const sobre = m[2] && !/^(?:todo|total|everything|the (?:total|whole))/i.test(m[2]) ? m[2].trim() : "";
  const lineas = lineasDichas(`${cifras.slice(0, m.index)}, ${cifras.slice(m.index + m[0].length)}`.replace(/^\s*,|,\s*$/g, "").trim()).lineas.map((x) => ({ ...x, descripcion: mayuscula(x.descripcion) }));
  if (!lineas.length || lineas.some((l) => !l.precio || DESCUENTO.test(l.descripcion))) return null;
  const i = sobre ? lineaNombrada(sobre, lineas) : -1;
  return { lineas, datos: sobre && i < 0 ? { sin_aplicar: una(m[0].replace(/^[\s,;]*(?:(?:y|and)\s+)?/i, ""), 200) } : { rebaja_de: `${m[1]}%${i >= 0 ? `#${i}` : ""}${en ? "en" : ""}` } };
}
/** A line that still carries a gift, a discount or a deposit in its name: its amount may not be what they charge. */
const DE_ORDEN = /^(?:el|la|the)\s+(?:primer\w*|segund\w|tercer\w?|cuart\w|quint\w|[uú]ltim\w|first|second|third|fourth|fifth|last)\b/i;
const dudosa = (d: Datos): string => lineasDe(d).find((l) => (l.precio === 0 ? DE_ORDEN.test(l.descripcion) : !!l.precio && (DESCUENTO.test(l.descripcion) || esRegalo(l.descripcion) || /\b(?:adelanto|anticipo|deposit|up front|vigencia)\b/i.test(l.descripcion))))?.descripcion ?? "";
/** Client, IVA, days and note that came with the work. */
function loDemas(texto: string, d: Datos): Datos {
  const c = nombreTras(texto, DE_QUIEN), modo = ivaDicho(texto), dias = Number(DIAS_RE.exec(texto)?.[1] ?? 0), { nota } = notaDicha(texto), e = extrasGuardados(d);
  return { ...d, ...(c && !d.cliente ? { cliente: c } : {}), ...(modo ? { iva: modo } : {}), ...(dias || nota || telefonoEn(texto) || correoEn(texto) ? { extras: JSON.stringify({ ...e, telefono: telefonoEn(texto) || e.telefono, correo: correoEn(texto) || e.correo, dias: dias || e.dias, notas: [e.notas, nota].filter(Boolean).join("\n") }) } : {}) };
}
/** «Soy Natalia de SolTec», «I do tree work», «in dollars please», «a wedding client»: who is quoting and how, never a work with a price. */
const PRESENTA = /^(?:soy|yo|hago|trabajo (?:en|con)|mi (?:negocio|empresa)|i|i m|im|my|this is|we|en dolares|in dollars|in [a-z]+$|pls|please|porfa|some|an? \w+ client)\b|\b(?:please|pls|porfa|por favor)$/;
/** «8 weeks, one filter», «A page, certification»: two things in one line, so it is not taken. */
const ENREDO = /\d[^,]*,|,.*\d|^(?:a|per|por|la|el) [^,]*,|\bincluded\b/i;
const SOLO_CUENTA = /^(?:units?|unidad(?:es)?|piezas?|pieces?|metros|meters|horas|hours)$/;
const SIN_DECIR_CUAL = /^(?:(?:entonces|bueno|pongale|ponga|diga|ok|pues|mejor|digamos|put|then|so|well|just|por|per|a|el|la|the|todo|incluido|cada|each|semana|week|quincena|mes|month|dia|day|hora|hour|visita|visit|persona|person|units?|unidad(?:es)?|piezas?|pieces?) ?)+$|^(?:otro trabajo|(?:el |la |the )?(?:trabajo|todo|total|mano de obra|labor|job|work|precio|price|cobro|son|serian|it is|its|i charge|about|como)\b.*)$/;
/** What the rules read by themselves when the model did not answer: amounts in dollars or without a currency, a discount, a wrong detail. */
/** A person, or a place that hires: «Condominio Los Robles», «Hotel Vista Azul». */
const paraEse = (t: string): string => personaSola(t) || (/^\p{Lu}\p{L}+ (?:y|and|&) \p{Lu}\p{L}+(?: \p{Lu}\p{L}+)?$/u.test(sinPunto(t).trim()) ? sinPunto(t).trim() : "") || (/^(?:condominio|hotel|restaurante|soda|residencial|edificio|asociaci[oó]n|escuela|colegio|iglesia|finca|villas?|cabinas|apartamentos)(?:\s+(?:(?:de|del|la|los|las)\s+)*\p{Lu}[\p{L}'-]*){1,4}$/iu.test(sinPunto(t).trim()) ? sinPunto(t).trim() : "");
export async function reglasDeCotizacion(texto: string, d: Datos, ctx: ToolContext, donde: { clave: string | null; otra: boolean; inicio: boolean }): Promise<Reglas | null> {
  const { clave, otra, inicio } = donde, cond = condicionesDe(texto, ctx.today.date);
  if ((clave?.startsWith("lineas") || clave === "cliente") && NO_SE_EL_NOMBRE.test(plano(texto).replace(/[^a-z0-9 ]+/g, " ").replace(/\s+/g, " ").trim()))
    return clave === "cliente" ? { datos: { ...d, cliente: armarCliente(di(ctx, "Cliente por confirmar", "Client to be confirmed"), "", "") } } : { datos: d, sigue: "igual" };
  if (cond) {
    const con = conCondiciones(cond, d), sinModelo = { ...ctx, ia: undefined };
    if (!cond.resto) return { datos: con, sigue: lineasDe(d).length && clave?.startsWith("lineas") ? { otra: "lineas" } : "igual" };
    const modo = cond.resto.split(" ").length <= 4 && !/\d/.test(cond.resto) ? ivaDicho(cond.resto) : null;
    if (modo) return { datos: { ...con, iva: modo }, sigue: "igual" };
    const r = await reglasDeCotizacion(cond.resto, con, sinModelo, donde); if (r) return r;
    const suelto = aparte(cond.resto, con, { campo: clave }); if (suelto) return suelto;
    // At the first message, «cotización para Marta Solano:» is the request and the client, never part of a work.
    const para = donde.inicio ? nombreTras(cond.resto, DE_QUIEN) : "", pedido = donde.inicio ? cond.resto.replace(ORDEN, "") : cond.resto;
    const obras = para ? pedido.replace(new RegExp(String.raw`^\s*(?:(?:para|for)\s+)?${para.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}\s*[,:]?\s*`, "iu"), "") : pedido;
    const l = lineasDichas(obras, para || undefined).lineas.filter((x) => x.precio);
    const { pendiente: _p, ...libre } = con; void _p;
    return l.length ? { datos: conLineas(loDemas(cond.resto, para && !con.cliente ? { ...con, cliente: para } : con), [...filas(con), ...l]), sigue: { otra: "lineas" } } : { datos: /\p{L}{3}|\d/u.test(cond.resto) && lineasDe(con).length ? { ...libre, sin_aplicar: una(cond.resto, 200) } : con };
  }
  const suelto = aparte(texto, d, { campo: clave }); if (suelto) return { datos: suelto.datos, ...(suelto.datos === d ? { aviso: suelto.aviso } : {}), sigue: "igual" };
  texto = enDias(texto);
  const hay = lineasDe(d), t = plano(texto), c = clienteDe(d), sigue: Reglas["sigue"] = otra ? "igual" : undefined;
  const pone = (dato: string, v: string): Datos => { const e = extrasGuardados(d), x = sinCorregir({ ...d, contacto: "" }); delete x.contacto; const tel = dato === "telefono" ? v : e.telefono, cor = dato === "correo" ? v : e.correo; return { ...x, ...(d.cliente ? { cliente: c.nombre } : {}), extras: JSON.stringify({ ...e, telefono: tel, correo: cor }) }; };
  if (clave === "correccion") { const v = valorCorrecto(txt(d.corrige), texto); return v ? { datos: pone(txt(d.corrige), v) } : null; }
  const mal = loQueEstaMal(texto);
  if (mal) {
    if (mal.dato === "cliente" || mal.dato === "nombre") { const { cliente: _, ...x } = d; void _; const e = extrasGuardados(d); return { datos: { ...x, extras: JSON.stringify(e) }, reabre: "cliente" }; }
    if (seVuelveAPedir(mal.dato)) { const v = valorCorrecto(mal.dato, texto); return v ? { datos: pone(mal.dato, v), sigue } : { datos: { ...pone(mal.dato, ""), corrige: mal.dato }, reabre: "correccion" }; }
    if (mal.dato === "precio" && hay.length && !/\d/.test(mal.resto)) { const i = hay.length === 1 ? 0 : lineaNombrada(texto, hay); return i < 0 ? { datos: d, aviso: dicho(`¿Cuál precio? Tengo: ${enUnaLinea(d)}. Dígamelo con el nombre del trabajo, por ejemplo: "${hay[0].descripcion} a ${esUsd(d) ? "$90" : "35 mil"}".`, `Which price? I have: ${enUnaLinea(d)}. Tell me with the name of the work, for example: "${hay[0].descripcion} at ${esUsd(d) ? "$90" : "35,000"}".`), sigue } : { datos: conLineas(d, hay.map((l, k) => (k === i ? { ...l, precio: null } : l))) }; }
  }
  // «…y seis cuadros a ocho mil pero le doy dos de regalo», all in one message: the works, and what goes free of one of them.
  const paraEl = nombreTras(texto, DE_QUIEN), sinSuyo = paraEl ? texto.replace(new RegExp(String.raw`^\s*(?:(?:es|it['’]?s|this is)\s+)?(?:para|for)\s+(?:(?:el|la|los|las|the)\s+)?${paraEl.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}\s*[,:]?\s*`, "iu"), "") : texto;
  const conRegalo = hablaDeDolares(texto) || texto.includes("$") ? null : conUnidadesGratis(trabajoDictado(inicio ? sinSuyo.replace(ORDEN, "") : sinSuyo), paraEl || c.nombre);
  if (conRegalo && hay.length + conRegalo.length <= QUOTE_MAX_ITEMS) return { datos: conLineas(loDemas(texto, d), [...hay, ...conRegalo.map((x) => ({ ...x, descripcion: mayuscula(x.descripcion) }))]), sigue: { otra: "lineas" } };
  // A gift was said among the works and it could not be told of which: nothing is confirmed until it is.
  if (!hay.length && !conRegalo && esRegalo(texto) && !texto.includes("$")) { const l = lineasDichas(inicio ? sinSuyo.replace(ORDEN, "") : sinSuyo, paraEl || c.nombre).lineas; if (l.length && l.every((x) => x.precio && !esRegalo(x.descripcion))) return { datos: { ...conLineas(loDemas(texto, d), l.map((x) => ({ ...x, descripcion: mayuscula(x.descripcion) }))), sin_aplicar: una(texto, 200) } }; }
  // «…y hágale un 10 % de descuento solo a la mano de obra»: the works on one side, the discount on the other. Never a line.
  const rebajado = !hay.length && !hablaDeDolares(texto) && !texto.includes("$") ? conDescuentoAparte(inicio ? texto.replace(ORDEN, "") : texto, ctx.locale === "en") : null;
  if (rebajado) return { datos: { ...conLineas(loDemas(texto, d), rebajado.lineas), ...rebajado.datos }, sigue: { otra: "lineas" } };
  const libres = hay.length ? unidadesRegaladas(texto, hay, lineaNombrada(texto, hay)) : null;
  if (libres) {
    const l = hay[libres.i], con = hay.flatMap((x, k) => (k === libres.i ? [{ ...x, cantidad: x.cantidad - libres.n }, { ...x, cantidad: libres.n, precio: 0 }] : [x]));
    const { sin_aplicar: _, pendiente: __, ...x } = d; void _; void __;
    return { datos: conLineas(x, con), aviso: dicho(`Dejé ${libres.n} sin costo y cobro ${l.cantidad - libres.n} de "${l.descripcion}".`, `I left ${libres.n} at no charge and I am charging ${l.cantidad - libres.n} of "${l.descripcion}".`), sigue };
  }
  // «Marielos Vindas», «it is for Carol Jensen», where another work was asked: who the quote is for. Only after a unit went free: elsewhere a name not taken keeps an unread work from being confirmed.
  const paraQuien = !inicio && hay.some((l) => l.precio === 0) && !c.nombre && !/\d/.test(texto) && clave?.startsWith("lineas") ? paraEse(texto.replace(/^\s*(?:(?:it['’]?s|it is|this is|es)\s+)?(?:para|for)\s+/i, "")) : "";
  if (paraQuien) return { datos: { ...d, cliente: paraQuien } };
  if (d.monto_suelto) {
    const { monto_suelto: suelto, ...x } = d;
    if (hay.length || clave !== "lineas") return reglasDeCotizacion(texto, x, ctx, { clave, otra, inicio });
    if (/\p{L}{3}/u.test(texto) && !/\d|\?\s*$/.test(texto) && t.split(" ").length <= 12 && !personaSola(texto) && !presentacionSola(texto) && !VA_ASI.test(t) && !/^(?:no|si|yes|omitir|skip|cada|each|total|en total)\b/.test(t)) {
      const junto = `${sinPunto(trabajoDictado(texto))} ${txt(suelto)}`, r = await reglasDeCotizacion(junto, x, ctx, { clave, otra, inicio }); if (r && filas(r.datos).length) return r;
      const l = lineasDichas(junto).lineas; if (l.length && l.every((y) => y.precio)) return { datos: conLineas(x, l), sigue: { otra: "lineas" } };
    }
  }
  // An amount alone, with no work: the work is asked and the amount is not lost.
  if (!inicio && clave === "lineas" && !hay.length && !d.monto_suelto && /^\s*(?:(?:son|a|at|for|por|it['’]?s|es)\s+)?(?:[$₡]\s*\d[\d.,]*|\d[\d.,]*\s*(?:mil|colones|d[oó]lares|dollars|bucks|thousand)(?:\s+(?:colones|d[oó]lares|dollars))?)\s*[.!]?\s*$/i.test(texto)) return { datos: { ...d, monto_suelto: una(sinPunto(texto), 120) }, aviso: dicho("Dígame también qué trabajo es.", "Tell me what the work is too.") };
  // «Done» with the currency still unknown: the question stays, and it is not a work.
  if (montosDichos(d).length && (VA_ASI.test(t) || /^(?:done|finish(?:ed)?|ya|listo)\b/.test(t))) return { datos: d, sigue: "igual" };
  if (montosDichos(d).length) { const r = enUnaMoneda(texto, d); if (r) return { datos: r, ...(r.montos || trasElPrecio(d) || filas(r).some((l) => l.precio === null) ? {} : { sigue: { otra: "lineas" } }) }; if (clave === "moneda_de") return null; }
  const en = ctx.locale === "en";
  if (hay.length && /^(?:(?:ya|mejor|no|please) )*(?:sin|quite(?: el)?|no) (?:el )?(?:descuento|discount)$|^(?:no|remove the) discount$/.test(t) && d.rebaja_de) { const { rebaja: _, rebaja_de: __, ...x } = d; void _; void __; return { datos: x, sigue }; }
  const de = hay.length ? descuentoDicho(texto, d, hay, en) : "";
  if (de && !hay.some((l) => l.precio === null) && montosDe(soloTrabajo(enCentavos(texto, esUsd(d)).texto.replace(/%/g, " "))).length <= 1) {
    const base = d.rebaja === "si" ? conLineas(d, hay) : d, { rebaja: _, ...x } = base; void _;
    return rebajadas(lineasDe(x), de, esUsd(d)) ? { datos: { ...x, rebaja_de: de } } : { datos: d, aviso: SIN_DESCUENTO, sigue };
  }
  // «No, déjelos en mil quinientos» with several works: which one is asked, and the old amount is not confirmed behind it.
  if ((!ctx.ia || t.split(" ").length > 9) && hay.length > 1 && clave === "cliente" && /^(?:(?:no|mejor|bueno|ok|y|sorry|actually)[ ,]+)*(?:dejel[oa]s?|deje|pongal[oa]s?|bajel[oa]s?|subal[oa]s?|leave (?:it|them)|keep (?:it|them)|make (?:it|them)) (?:(?:en|a|at)\b.*\b(?:\d+|mil|cien\w*|\w*cientos|quinientos|thousand)\b|(?:como|as|how|the way) )/.test(t) && montosDe(texto).length <= 1) return { datos: { ...d, sin_aplicar: una(sinPunto(texto), 240) } };
  // «El andamio ya no»: that work goes out.
  const fuera = hay.length > 1 && !/\d|\?/.test(texto) ? /^(?:(?:no|y|mejor|ah) )*(?:el |la |los |las |the )?(.{3,60}?) (?:ya no(?: va)?|mejor no|not anymore|no longer)$/.exec(t)?.[1] : "", va = fuera ? lineaNombrada(fuera, hay) : -1;
  if (va >= 0) return { datos: conLineas(d, hay.filter((_, k) => k !== va)), aviso: dicho(`Quité "${hay[va].descripcion}".`, `I took out "${hay[va].descripcion}".`), sigue };
  // A name where the work is asked is who the quote is for.
  // «No, leave the faucet at 30 like before», with the notes being asked: the price of that line, never a note.
  const deja = hay.length ? /^(?:(?:h+m+|no|ay|mejor|sorry|ok|bueno|actually)[ ,]+)*(?:leave|keep|put|deje|dejeme|ponga|pongale) ((?:the|el|la|los|las) .{3,60}?) (?:at|to|en|a) [$₡]?(\d+(?:[.,]\d+)*)( mil)?(?: (?:cada|each|like|como|as|otra|again|que|colones|dolares|dollars)\b.*)?$/.exec(sinPunto(texto).normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase()) : null;
  if (deja) { const k = lineaNombrada(deja[1], hay), n = deja[3] ? Number(deja[2].replace(",", ".")) * 1000 : Number(deja[2].replace(/[.,](?=\d{3}\b)/g, "").replace(",", ".")); if (k >= 0 && n > 0 && (esUsd(d) || n >= 500)) return { datos: conLineas(d, hay.map((l, x) => (x === k ? { ...l, precio: n } : l))), sigue }; }
  // «Actually 16 pages», «mejor 16 páginas»: how many of the line that counts pages.
  const mas = /^(?:(?:no|ay|perdon|sorry)[ ,]+)*(?:actually|mejor|better|make it|make that|en realidad|que sean|pongale)[ ,]+(\d{1,4}) ([a-z]{4,})$/.exec(t.replace(/['’]/g, " ")), cual = mas ? hay.flatMap((l, k) => (l.cantidad > 1 && plano(l.descripcion).split(/[^a-z]+/).includes(mas[2]) ? [k] : [])) : [];
  if (mas && cual.length === 1 && Number(mas[1]) > 0) return { datos: conLineas(d, hay.map((l, k) => (k === cual[0] ? conOtraCantidad(l, Number(mas[1])) : l))), sigue };
  if (hay.length && !hablaDeDolares(texto) && !hablaDeColones(texto)) { const v = vezEnLineas(texto, hay, c.nombre); if (v) return "cliente" in v ? { datos: { ...d, cliente: armarCliente(v.cliente, c.telefono, c.correo) }, sigue } : { datos: conLineas(d, v.lineas), sigue }; }
  const persona = !inicio && (clave === "lineas" && !hay.length || clave?.startsWith("precio_")) ? personaSola(texto) : "";
  if (persona && c.nombre && plano(c.nombre) !== plano(persona)) return { datos: d, aviso: dicho(`La cotización va para ${c.nombre}. Si es otro cliente, escriba "para ${persona}".`, `The quote is for ${c.nombre}. If it is another client, type "for ${persona}".`), sigue };
  if (persona) return { datos: { ...d, cliente: persona }, aviso: dicho(`Lo anoté como el cliente: ${persona}.`, `I noted it as the client: ${persona}.`) };
  // «Pintor», «Cerrajería La Llave»: who somebody is. It is not a work, and nobody is asked its price.
  const quienEs = !hay.length && (inicio || clave === "lineas") ? presentacionSola(inicio ? texto.replace(ORDEN, "").replace(PEDIDO, " ") : texto) : null;
  if (quienEs) { const n = sinPunto(inicio ? texto.replace(ORDEN, "").replace(PEDIDO, " ") : texto); return { datos: d, aviso: quienEs === "oficio" ? dicho("Entendido. Ahora el trabajo que va a hacer.", "Got it. Now the work you are going to do.") : dicho(`"${n}" no lo puse como trabajo. Si es el cliente, escriba "para ${n}".`, `I did not add "${n}" as work. If it is the client, type "for ${n}".`) }; }
  const cuerpo = inicio ? texto.replace(ORDEN, "").replace(PEDIDO, " ") : texto, suelta = !hay.length && sinMoneda(notaDicha(cuerpo.replace(new RegExp(`(?:para|for)\\s+${nombreTras(texto, DE_QUIEN).replace(/[^\p{L} ]/gu, ".") || "(?!)"}\\s*[:,]?`, "u"), " ")).resto);
  const m = enCentavos(cuerpo, esUsd(d) || suelta);
  const quien = nombreTras(texto, DE_QUIEN) || c.nombre, moneda = (l: ConMoneda[]): ConMoneda[] => l.map((x) => (x.precio && x.moneda === "USD" && (suelta || m.duda.includes(Math.round(x.precio * 100))) ? { ...x, moneda: null } : x));
  // The price that was asked.
  const pedida = clave?.startsWith("precio_") ? filas(d).findIndex((l) => l.precio === null && claveDePrecio(l) === clave) : -1;
  // «$40, 8 weeks, plus one filter for $125»: all of it is read or none.
  const juntos = pedida >= 0 || !hay.length && (inicio || clave === "lineas") ? montoYCuantos(m.texto, pedida >= 0 ? filas(d)[pedida].descripcion : "") : null;
  if (juntos && !juntos.length) return { datos: { ...d, monto_suelto: una(sinPunto(cuerpo), 120) }, aviso: dicho("Dígame también qué trabajo es.", "Tell me what the work is too.") };
  if (juntos && (!m.usd.length || m.usd.length === juntos.length) && !suelta && !m.duda.length) {
    const usd = m.usd.length > 0, l = juntos.map((x) => (usd ? { ...x, ...(x.precio === null ? {} : { precio: x.precio / 100 }), ...(x.duda ? { duda: x.duda / 100 } : {}) } : x));
    if ((!hay.some((x) => x.precio !== null) || usd === esUsd(d)) && l.every((x) => !x.duda || Number.isInteger(x.duda))) return { datos: { ...conLineas(loDemas(texto, d), [...filas(d).filter((_, k) => k !== pedida), ...l]), ...(usd ? { moneda: "USD" } : {}) } };
  }
  // An answer that is another work with its price, and never the one that was asked: its own line. What was only an introduction leaves the list.
  if (pedida >= 0 || hay.length && hay.every((x) => x.precio === null)) {
    const l = conSuMoneda(lineasDichas(m.texto, quien).lineas, m.usd, { ...d, lineas: [] }).map((x) => ({ ...x, descripcion: mayuscula(x.descripcion.replace(/^(?:(?:tambi[eé]n|also|agregu?e|add|ponga|p[oó]ngale|bueno|es|son|m[aá]s)\s*,?\s+)+(?=\p{L}{3}|\d)/iu, "")) })), quedan = hay.filter((x) => x.precio !== null || !PRESENTA.test(plano(x.descripcion)) && clasificarNombre(x.descripcion) !== "nombre");
    // «22 units, 18,000 each»: how many of the one that was asked.
    if (pedida >= 0 && !m.usd.length && l.length === 1 && l[0].cantidad > 1 && l[0].precio && filas(d)[pedida].cantidad === 1 && (SOLO_CUENTA.test(plano(l[0].descripcion)) || /^(?:son|serian|they are|there are|its|it s) \d/.test(t) && !/\s/.test(l[0].descripcion))) return { datos: { ...d, [clave!]: `${l[0].cantidad}x${l[0].precio}` } };
    if (l.length && !DESCUENTO.test(texto) && !/\b(?:off|descuento|discount|rebaj\w*|anticipo|adelanto|deposit|she|he|they|ella|ellos)\b/.test(t) && !l.some((x) => ENREDO.test(x.descripcion)) && l.every((x) => x.precio && !SIN_DECIR_CUAL.test(plano(x.descripcion)) && lineaNombrada(x.descripcion, hay) < 0)) return { datos: conMonedas(loDemas(texto, d), moneda([...quedan.map((x) => ({ ...x, moneda: (esUsd(d) ? "USD" : "CRC") as Moneda })), ...l])), ...(quedan.some((x) => x.precio === null) ? {} : { sigue: { otra: "lineas" } }) };
  }
  // «Rebájele 12.500 al total» is not the price that was asked, and neither is the price of another work.
  if (pedida >= 0 && /\b(?:rebaj\w*|descuento de|\d+ off|take off)\b/.test(t) && !/\b(?:queda\w*|sale|seria\w*|comes to)\b/.test(t) || pedida >= 0 && m.usd.length && lineasDichas(m.texto, quien).lineas.some((x) => x.precio && !SIN_DECIR_CUAL.test(plano(x.descripcion)) && lineaNombrada(x.descripcion, hay) < 0)) return { datos: { ...d, sin_aplicar: una(texto, 200) } };
  // «Rewire the guest house 1200», from who writes in English: it is hardly ₡1,200. Which money is asked.
  if (!m.usd.length && ctx.locale === "en" && !hay.length && (inicio || clave === "lineas") && !hablaDeColones(texto) && !/\b(?:thousand|mil)\b|₡/i.test(texto)) {
    const l = lineasDichas(cuerpo, quien).lineas;
    if (l.length && l.every((x) => x.cantidad === 1 && x.precio !== null && x.precio >= 100 && x.precio < 5000)) return { datos: conMonedas(loDemas(texto, d), l.map((x) => ({ ...x, descripcion: mayuscula(x.descripcion), moneda: null }))) };
  }
  if (!m.usd.length) return null;
  if (pedida >= 0) {
    const antes = filas(d), p = precioDicho(m.texto, antes[pedida]), otro = conPrecio(antes[pedida], p);
    if (PRECIO_VALIDO.test(p) && otro && lineaNombrada(texto, antes.filter((_, k) => k !== pedida)) < 0) {
      const base: ConMoneda[] = antes.map((l) => { const x = l.precio === null && txt(d[claveDePrecio(l)]) ? conPrecio(l, txt(d[claveDePrecio(l)])) ?? l : l; return { ...x, moneda: esUsd(d) ? "USD" : "CRC" }; });
      return { datos: conMonedas(d, moneda(base.map((x, k) => (k === pedida ? { ...otro, precio: (otro.precio ?? 0) / 100, moneda: "USD" } : x))), true) };
    }
  }
  if (hay.length) {
    const cent = enCentavosDe(d), suyo = clave?.startsWith("lineas") ? await sobreLasLineas(m.texto, cent, { ...ctx, ia: undefined }, clave) : { datos: await corregirEnColones(m.texto, cent, { ...ctx, ia: undefined }) ?? cent };
    if (suyo && !suyo.aviso && JSON.stringify(suyo.datos) !== JSON.stringify(cent)) return { datos: conMonedas(suyo.datos, moneda(conSuMoneda(lineasDe(suyo.datos), m.usd, d))), sigue };
    // «Anticipo de $100» is a note, and the question that takes notes keeps it.
    if (clave === "extras" && notaDicha(texto).nota) return null;
    if (suyo && !otra) return { datos: { ...d, sin_aplicar: una(texto, 200) } };
  }
  const l = conSuMoneda(lineasDichas(m.texto, quien).lineas.filter((x) => !/^(?:Otro trabajo|Trabajo)$/.test(x.descripcion)), m.usd, { ...d, lineas: [] });
  if (!l.some((x) => x.precio)) return null;
  const todas = conMonedas(loDemas(texto, d), moneda([...hay.map((x) => ({ ...x, moneda: (esUsd(d) ? "USD" : "CRC") as Moneda })), ...l])), rebaja_de = descuentoDicho(texto.replace(/\$\s*\d[\d.,]*(?!\s*(?:off|de descuento|discount))/gi, " "), todas, l, en);
  return { datos: { ...todas, ...(rebaja_de && !hay.length ? { rebaja_de } : {}) }, ...(todas.montos || l.some((x) => x.precio === null) ? {} : { sigue: { otra: "lineas" } }) };
}

/** «Gracias», with a price never given: the lines that have one make the quote, and the note says which is still to be priced. */
function alCerrar(d: Datos, ctx: ToolContext): Datos {
  const l = filas(d), suyo = (x: LineaC) => txt(d[claveDePrecio(x)]), sin = l.filter((x) => x.precio === null && !x.duda && !suyo(x)), n: Datos = { ...d };
  for (const x of l) if (x.precio === null && x.duda && !suyo(x)) n[claveDePrecio(x)] = `=${x.duda}`;
  if (sin.length && sin.length < l.length) {
    const e = extrasEn(d), nota = di(ctx, `Precio por confirmar: ${sin.map((x) => x.descripcion).join(", ")}.`, `Price to be confirmed: ${sin.map((x) => x.descripcion).join(", ")}.`);
    n.lineas = l.filter((x) => !sin.includes(x)).map(aFila); n.extras = JSON.stringify({ ...e, notas: [e.notas, nota].filter(Boolean).join("\n") });
  }
  return n;
}
/** The amounts taken as the total of several units because nobody said it: shown until they do. */
const supuestos = (d: Datos, en: boolean): string => filas(d).filter((l) => l.duda && txt(d[claveDePrecio(l)]) === `=${l.duda}` && !JUNTAS.test(plano(txt(d.charla)))).map((l) => (en ? `I took ${dineroDe(d, l.duda!, true)} as the price of all ${l.cantidad} of "${l.descripcion}". If it is for each one, tell me.` : `Tomé ${dineroDe(d, l.duda!)} como el precio de las ${l.cantidad} unidades de "${l.descripcion}". Si es por cada una, dígamelo.`)).join("\n");
const JUNTAS = /\b(?:junt[oa]s|en total|together|in total|por tod[oa]s?|for all)\b/;
/** What is optional is offered here, once and all together: it is never a question of its own. */
function puedeAgregar(d: Datos, en: boolean): string {
  const e = extrasEn(d); if (!d.charla || e.notas) return "";
  const falta = [...(e.telefono || e.correo ? [] : [en ? "the client's WhatsApp or email" : "el WhatsApp o el correo del cliente"]), ...(d.iva ? [] : [en ? "VAT" : "el IVA"]), en ? "warranty" : "garantía", en ? "timing" : "plazo"];
  return en ? `${mayuscula(falta.slice(0, -1).join(", "))} or ${falta.at(-1)}. Optional: tell me here.` : `${mayuscula(falta.slice(0, -1).join(", "))} o ${falta.at(-1)}. Es opcional: dígamelo aquí.`;
}

export default definirFlujo({
  id: "hacer_cotizacion",
  titulo: dicho("Cotización", "Quote"),
  description: "Hacer una cotización para un cliente del profesional: trabajos con precio, IVA, vigencia y notas. Entrega el PDF en la conversación. No es para quien quiere RECIBIR cotizaciones.",
  auth: "professional",
  pantalla: "cotizacion",
  confirmar: dicho("Crear cotización", "Create quote"),
  // Quien quiere que le coticen («quiero una cotización de pintura») publica una solicitud: eso no empieza aquí.
  empieza: /\b(hacer(le)?|hagale|haga(me)?|haz|crear|cree(me)?|armar|arme(me)?|preparar|prepare(me)?|generar|genere(me)?|make|create|prepare|write up|write|draft|put together)( me)?( a| an| una?| la| mi| my| otra| nueva| new){0,2} (cotizacion|proforma|presupuesto(?! (?:familiar|mensual|personal|semanal|del hogar|de (?:la|mi) casa|de gastos))|quote|quotation|estimate)\b|\b(quiero|necesito|ocupo|i want to|i need to|deseo) cotizar(le)?\b|^(?:una |otra |nueva |a |another |new )+(?:cotizacion|proforma|quote|estimate)$|^(cotizacion|proforma|quote|estimate) (para|for)\b|^cotizar(le)?\b|^(?:cotizacion|proforma|quote|estimate) .*(?:\d mil|\b\d{4,}|\bcolones|\bcada un[oa]|\beach)\b|^(?:una )?(?:cotizacion|proforma|quote|estimate)(?: (?:porfa\w*|por favor|please|pls))?$|^(?:una )?(?:cotizacion|proforma|quote|estimate) (?:(?:porfa\w*|por favor|please|pls) ?)?(?:$|(?:yo )?soy (?!de |nuev)|(?:i m|i am) (?!looking|in |new ))|\b(?:cotizacion|proforma|quote|estimate|bid)\b.{0,30}\b(?:a|para|for|to) (?:un|una|mi|my|a) (?:client[ea]|client|customer|homeowner)\b(?! service)|\bcoti(?:ce|cele|zar|zarle) a (?:un|una|mi) client[ea]\b|\bi (?:want|need|have) to quote\b|\b(?:pasar|dar|mandar|enviar)le (?:el |un )?precio a\b/,
  impide: async (_d, ctx) => (ctx.user && !ctx.user.isProfessional && !ctx.user.isAdminPro ? { text: di(ctx, "Las cotizaciones se hacen con un perfil profesional, y su cuenta todavía no lo tiene. Crearlo es gratis.", "Quotes are made with a professional profile, and your account does not have one yet. Creating it is free."), href: `${di(ctx, "", "/en")}/registro/profesional`, ctaLabel: di(ctx, "Crear mi perfil", "Create my profile") } : null),
  campos: (d) => [campoDocumento, campoIdioma, campoLengua, campoTraduccion, campoContacto, campoCharla, campoSobran, campoSinLeer, campoDichos, campoRebajaDe, campoSinAplicar, pendiente, campoMoneda, campoCorrige, campoCorreccion, campoMontos, campoMontoSuelto, monedaDe, campoPorAclarar, sinAclarar, lineas, { ...aclaracionDe(d), obligatorio: true }, ...filas(d).filter((l) => l.precio === null).map((l) => campoDePrecio(l, esUsd(d))), rebaja, cliente, campoCedula, d.charla ? { ...iva, obligatorio: false, callado: true } : iva, ...(d.quien ? [quien] : []), extras],
  documento: { campo: "documento", esSuyo: (id, ctx) => suyo("cotizacion", id, ctx) },
  alCerrar,
  corregir: corregirCotizacion,
  siempre: sobreLasLineas,
  conserva: (antes, despues, texto) => conPendiente(antes, despues, texto, lineasDe),
  directa: dictadoDeCotizacion,
  chipsDeResumen: chipsDeIdioma,
  preparar: async (d, ctx) => { const desde = lenguaDe(d, ctx), a = idiomaDe(d, ctx); return conTraduccion({ ...d, lengua: desde }, piezasDeCotizacion(d), a, desde, ctx); },
  entero: (t, donde, ctx) => cotizacionEntera(t, donde, enLengua(ctx, lenguaDe(donde.datos, ctx, t)), (l) => ({ lineas: l.map(aFila) }), sinRebajar(donde.datos)),
  reglas: reglasDeCotizacion,
  deReglas: ["montos", "corrige", "monto_suelto"],
  lector: leerCambio,
  lectorPara: paraElLector,
  review: (d, ctx) => {
    const t = totalesDe(d), e = extrasEn(d), en = ctx.locale === "en", sinDecir = sinIvaDicho(d), sin = d.iva === "exento" || sinDecir;
    return [
      ...(sin || modoDe(d) === "incluido" ? [] : [{ label: "Subtotal", value: dineroDe(d, t.base, en) }, { label: en ? "VAT (13%)" : "IVA (13 %)", value: dineroDe(d, t.iva, en) }]),
      { label: sin && !sinDecir ? (en ? "Total, no VAT" : "Total, sin IVA") : "Total", value: dineroDe(d, t.total, en) },
      // The lines already add up to the total: a Subtotal below them would be a second price.
      ...(modoDe(d) === "incluido" ? [{ label: en ? "VAT" : "IVA", value: en ? "Already included in the prices." : "Ya va incluido en los precios." }] : []),
      ...(sinDecir ? [{ label: en ? "VAT" : "IVA", value: en ? "Not specified. The document says so." : "No especificado. El documento lo dice así." }] : []),
      ...(supuestos(d, en) ? [{ label: en ? "Please check" : "Revise esto", value: supuestos(d, en) }] : []),
      ...(d.sobran ? [{ label: en ? "Did not fit" : "No cupieron", value: en ? `A quote holds ${QUOTE_MAX_ITEMS} lines. Left out: ${txt(d.sobran)}. Put some together, or make another quote with them.` : `Una cotización lleva hasta ${QUOTE_MAX_ITEMS} renglones. Quedaron fuera: ${txt(d.sobran)}. Puede juntar algunos o hacer otra cotización con ellos.` }] : []),
      { label: en ? "Valid for" : "Vale por", value: en ? `${e.dias} ${e.dias === 1 ? "day" : "days"}` : `${e.dias} ${e.dias === 1 ? "día" : "días"}` },
      ...filaDeTraduccion(d, piezasDeCotizacion(d), idiomaDe(d, ctx), desdeDe(d, ctx), ctx, (f) => { const x = enDocumento(d, f); return [...x.trabajos.map((l) => l.descripcion), x.notas].filter(Boolean).join("\n"); }),
      ...(puedeAgregar(d, en) ? [{ label: en ? "You can add" : "Puede agregar", value: puedeAgregar(d, en) }] : []),
    ];
  },
  async execute(d, ctx) {
    const en = ctx.locale === "en", hay = lineasDe(d), c = clienteDe(d), e = extrasEn(d), a = idiomaDe(d, ctx), desde = desdeDe(d, ctx);
    if ((d.sin_aplicar || dudosa(d)) && d.pendiente !== "igual") return { ok: false, error: di(ctx, "Queda un cambio sin aplicar.", "A change is still not applied."), campos: ["pendiente"] };
    if (!hay.length || hay.some((l) => l.precio === null)) return { ok: false, error: en ? "A price is missing." : "Falta un precio.", campos: ["lineas"] };
    const f = a === desde ? (s: string) => s : pasoDe(d, piezasDeCotizacion(d), a); if (!f) return { ok: false, error: SIN_TRADUCIR(a)[ctx.locale], campos: ["idioma"] };
    const doc = enDocumento(d, f);
    const r = await servidorDeDocumentos.guardarCotizacion({
      documentId: txt(d.documento), clientName: c.nombre, clientPhone: e.telefono, clientEmail: e.correo, title: "", taxMode: modoDe(d), validDays: e.dias, ...(d.cedula ? { clientCedula: txt(d.cedula) } : {}), documentLang: a, notes: [doc.notas, d.quien ? `${a === "en" ? "Quote from" : "Cotiza"}: ${txt(d.quien)}.` : ""].filter(Boolean).join("\n"),
      items: renglonesDe(d).map((x, i) => ({ ...x, description: doc.trabajos[i].descripcion })),
    }, ctx);
    if (!r.ok) return { ok: false, error: r.error };
    return {
      ok: true, href: `${en ? "/en" : ""}/dashboard/profesional?tab=quotes`, ctaLabel: en ? "See my quotes" : "Ver mis cotizaciones",
      text: `${en ? `Done. Quote No. ${r.numero} for ${c.nombre} is ${dineroDe(d, totalesDe(d).total, true)}. If you want to change something, just tell me and I'll update it.` : `Listo. La cotización N.º ${r.numero} para ${c.nombre} es de ${dineroDe(d, totalesDe(d).total)}. Si quiere cambiar algo, dígamelo y la actualizo.`}${OFRECE_COPIA(d, ctx)}`,
      archivo: { name: r.archivo, mime: "application/pdf", generar: { tipo: "cotizacion", datos: { id: r.id } } },
    };
  },
});
