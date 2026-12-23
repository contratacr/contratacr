import { definirFlujo, type Campo, type Datos, type Fila } from "@/lib/asistente/flujos/tipos";
import { campoDocumento, di, dicho, mayuscula, nombreTras, plano, sinPunto, txt, una, CORREO } from "./_comun";
import { PRECIO_VALIDO, SIN_EXTRAS, cantidadDicha, conPrecio, correoEn, enDolares, extrasDe, ivaDicho, leerLineas, lineaNombrada, lineasDichas, montosDe, notaDicha, precioDicho, soloTrabajo, telefonoEn, DIAS_RE, type Extras, type LineaC } from "./lineas";
import { servidorDeDocumentos, suyo } from "./servidor";
import { colones } from "@/lib/asistente/tools/negocio/_comun";
import { TELEFONO } from "@/lib/quote-ai";
import { QUOTE_MAX_ITEMS, desgloseQuote, quoteTotals, type QuoteTaxMode } from "@/lib/quotes";
import { sinTildes } from "@/lib/texto-fuente";

/**
 * LA COTIZACIÓN, HECHA EN LA CONVERSACIÓN (22-dic-2026). Pide lo mismo que el
 * formulario, muestra el total y, al confirmar, la guarda por la misma ruta
 * (/api/quotes: mismos permisos, límites y numeración) y entrega el PDF.
 */
const PEDIDO = /\b(?:cotizaci[oó]n(?:es)?|cotizar(?:le)?|cotice(?:le)?|presupuesto|proforma|quote|estimate)\b/i;
const DE_QUIEN = "[Cc]otizaci[oó]n a|[Pp]roforma a|para|pa|for|cliente|client|a nombre de|[Cc]otizar(?:le)?\\s+al?";
const ORDEN = new RegExp(String.raw`^.*?${PEDIDO.source}\s*(?:de|por|of|que diga|with|con)?\s*[:,.]?\s*`, "i");
/** «Marta Solano, marta@…», «cotización para Marta Solano», where the work is asked: that is the client, not a line. */
const NOMBRE_PROPIO = /^\p{Lu}[\p{L}'.-]+(?: (?:(?:de|del|la|los|y|and|&) )*\p{Lu}[\p{L}'.-]+){0,4}$/u;
function soloCliente(t: string): string {
  const contacto = correoEn(t) || telefonoEn(t), para = /^\s*(?:(?:una? |a )?(?:cotizaci[oó]n|proforma|quote|estimate)\s+)?(?:es\s+)?(?:para|for|cliente:?|client:?)\s+/i;
  if ((!contacto && !para.test(t)) || montosDe(soloTrabajo(t)).length) return "";
  const nombre = una(t.replace(para, "").replace(CORREO, " ").replace(TELEFONO, " ").replace(/\b(?:whats?app|tel[eé]fono|tel|correo|email|phone)\b\s*:?/gi, " ").replace(/[,;|]+/g, " "), 120);
  return NOMBRE_PROPIO.test(nombre) ? armarCliente(nombre, telefonoEn(t), correoEn(t)) : "";
}
const aFila = (l: LineaC): Fila => ({ descripcion: l.descripcion, cantidad: String(l.cantidad), ...(l.precio === null ? {} : { precio: String(l.precio) }) });

/** Las filas guardadas; una contestada en una sola frase («mano de obra 40 mil») se lee aquí. */
function filas(d: Datos): LineaC[] {
  const v = Array.isArray(d.lineas) ? (d.lineas as Fila[]) : [];
  return v.slice(0, QUOTE_MAX_ITEMS).flatMap((f): LineaC[] => {
    if (f.cantidad === undefined) return lineasDichas(f.descripcion ?? "").lineas;
    const cantidad = Number(f.cantidad), precio = f.precio === undefined ? null : Number(f.precio);
    return f.descripcion && cantidad > 0 && cantidad <= 9999 && (precio === null || (Number.isInteger(precio) && precio >= 0)) ? [{ descripcion: f.descripcion.slice(0, 140), cantidad, precio }] : [];
  }).slice(0, QUOTE_MAX_ITEMS);
}
const claveDePrecio = (l: LineaC) => `precio_${sinTildes(l.descripcion).replace(/[^a-z0-9]+/g, "_").replace(/^_|_$/g, "").slice(0, 48)}`;
/** Las líneas con los precios que se contestaron aparte. */
export const lineasDe = (d: Datos): LineaC[] => filas(d).flatMap((l) => { const p = l.precio === null ? txt(d[claveDePrecio(l)]) : ""; const r = p ? conPrecio(l, p) : l; return r ? [r] : []; });
const conLineas = (d: Datos, l: LineaC[]): Datos => ({ ...Object.fromEntries(Object.entries(d).filter(([k]) => !k.startsWith("precio_"))), lineas: l.slice(0, QUOTE_MAX_ITEMS).map(aFila) });

/** «Rosa Mora | 88887777 | rosa@correo.com» */
const clienteDe = (d: Datos) => { const [nombre = "", telefono = "", correo = ""] = txt(d.cliente).split("|").map((x) => x.trim()); return { nombre: una(nombre, 80), telefono, correo }; };
const armarCliente = (nombre: string, telefono = "", correo = "") => (telefono || correo ? [nombre, telefono, correo].join(" | ").trim() : nombre);
export function extrasEn(d: Datos): Extras {
  let e = SIN_EXTRAS;
  try { const x = JSON.parse(txt(d.extras) || "{}") as Partial<Extras>; e = { telefono: String(x.telefono ?? ""), correo: String(x.correo ?? ""), dias: Math.min(90, Math.max(1, Math.round(Number(x.dias)) || 15)), notas: String(x.notas ?? "").slice(0, 1000) }; } catch { /* sin extras */ }
  const c = clienteDe(d);
  return { ...e, telefono: e.telefono || c.telefono, correo: e.correo || c.correo };
}
const telefonoBonito = (t: string) => t.replace(/^(\d{4})(\d{4})$/, "$1-$2");

export function totalesDe(d: Datos) {
  const tax_mode = (txt(d.iva) || "incluido") as QuoteTaxMode;
  return desgloseQuote({ ...quoteTotals(lineasDe(d).map((l) => ({ description: l.descripcion, quantity: l.cantidad, unit_price: l.precio ?? 0 })), tax_mode), tax_mode });
}

function campoDePrecio(l: LineaC): Campo {
  const de = l.descripcion;
  return {
    clave: claveDePrecio(l), tipo: "texto", extraer: false, max: 40,
    etiqueta: dicho(`Precio de ${de}`, `Price of ${de}`),
    pregunta: l.cantidad !== 1 ? dicho(`¿Cuánto cobra por cada unidad de "${de}"? Son ${l.cantidad}.`, `How much do you charge per unit of "${de}"? There are ${l.cantidad}.`) : dicho(`¿Cuánto cobra por "${de}"?`, `How much do you charge for "${de}"?`),
    leer: (t) => precioDicho(t, l),
    validar: (v, d) => {
      const x = txt(v);
      if (x === "quitar") return filas(d).length > 1 ? null : dicho("Es el único trabajo de la cotización. ¿Cuánto cobra?", "It's the only work in the quote. How much do you charge?");
      if (PRECIO_VALIDO.test(x)) return null;
      if (x === "!dolares") return dicho("La cotización sale en colones. ¿Cuánto es en colones?", "The quote is in colones. How much is it in colones?");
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

const lineas: Campo = {
  clave: "lineas", tipo: "grupo", max: QUOTE_MAX_ITEMS, conOtros: true,
  etiqueta: dicho("Trabajos", "Work"),
  pregunta: dicho("¿Qué trabajo va a cotizar y cuánto cobra?", "What work are you quoting and how much do you charge?"),
  // A line without its price: the price is the next question.
  sigue: (l) => l.some((x) => !x.precio),
  aviso: (t) => (enDolares(t) ? dicho("La cotización sale en colones.", "The quote is in colones.") : null),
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
    if (!PEDIDO.test(t)) return null;
    const cliente = nombreTras(t, DE_QUIEN), pedido = notaDicha(t).resto.replace(ORDEN, ""), trabajo = soloTrabajo(pedido, cliente);
    if (!/\p{L}{3}/u.test(trabajo) || /^(?:para |pa |for |a )?(?:un |una |mi |a |my |el |la )?(?:nuev[oa] |new )?(?:cliente|clienta|client|trabajo|job|customer|por favor|please|gracias)$/i.test(trabajo)) return null;
    const l = await leerLineas(pedido, cliente, ctx);
    return l.length ? l.map(aFila) : null;
  },
  mostrar: (_v, _ctx, d) => lineasDe(d).map((l) => (l.cantidad === 1 ? `${l.descripcion}: ${colones(l.precio ?? 0)}` : `${l.descripcion}: ${l.cantidad} × ${colones(l.precio ?? 0)} = ${colones(l.cantidad * (l.precio ?? 0))}`)).join("\n"),
};

const cliente: Campo = {
  clave: "cliente", tipo: "texto", max: 240, alias: ["nombre", "nombre del cliente", "clienta", "name"], etiqueta: dicho("Cliente", "Client"),
  pregunta: dicho("¿Para quién es la cotización? Con el nombre basta. Si quiere, agregue el WhatsApp o el correo.", "Who is the quote for? The name is enough. You can add their WhatsApp or email."),
  leer: (t) => {
    const nombre = una(sinPunto(t.replace(CORREO, " ").replace(TELEFONO, " ").replace(/\b(?:whats?app|tel[eé]fono|correo|email|phone)\b\s*:?/gi, " ").replace(/\|/g, " ").replace(/^\s*(?:es\s+|it's\s+)?(?:para|for|el cliente es|la clienta es|the client is|se llama)\s+/i, "")).replace(/\s*[,;]\s*(?=[,;]|$)/g, ""), 80);
    return armarCliente(mayuscula(nombre), telefonoEn(t), correoEn(t));
  },
  extraer: (t) => nombreTras(t, DE_QUIEN) || null,
  validar: (v) => (/\p{L}{2}/u.test(txt(v).split("|")[0]) ? null : dicho("¿Cómo se llama el cliente?", "What's the client's name?")),
  mostrar: (_v, _ctx, d) => { const c = clienteDe(d), e = extrasEn(d); return [c.nombre, telefonoBonito(e.telefono), e.correo].filter(Boolean).join("\n"); },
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
  // Ya se lee en las líneas del total.
  mostrar: () => "",
};
const extras: Campo = {
  clave: "extras", tipo: "texto", obligatorio: false, delModelo: false, max: 1600, etiqueta: dicho("Nota", "Note"),
  pregunta: (d) => { const c = extrasEn(d); return dicho(`¿Agrego algo más? Puede ser ${c.telefono ? "" : "el WhatsApp del cliente, "}una nota (garantía, plazo, forma de pago) o por cuántos días vale. Si no me dice, vale 15 días.`, `Anything else to add? It can be ${c.telefono ? "" : "the client's WhatsApp, "}a note (warranty, timing, payment) or how many days it is valid. If you don't say, it is valid for 15 days.`); },
  leer: (t, _ctx, d) => JSON.stringify(extrasDe(t, extrasEn(d))),
  // «25 mil», with a line still without its price: that is the price.
  desvio: (t, _ctx, d) => { const l = filas(d).find((x) => x.precio === null && !txt(d[claveDePrecio(x)])), p = l && /^\D{0,4}\d[\d.,]*\s*(?:mil|thousand|colones|k)?(?:\s+colones)?\W*$/i.test(t.trim()) ? precioDicho(t, l) : ""; return l && PRECIO_VALIDO.test(p) ? { datos: { [claveDePrecio(l)]: p } } : null; },
  extraer: (t) => { const telefono = telefonoEn(t), correo = correoEn(t), { nota: notas, resto } = notaDicha(t), dias = Number(DIAS_RE.exec(resto)?.[1] ?? 0); return PEDIDO.test(t) && (telefono || correo || dias || notas) ? JSON.stringify({ ...SIN_EXTRAS, telefono, correo, notas, ...(dias ? { dias } : {}) }) : null; },
  mostrar: (_v, _ctx, d) => extrasEn(d).notas,
};

export async function corregirCotizacion(texto: string, d: Datos, ctx: Parameters<NonNullable<Campo["leer"]>>[1]): Promise<Datos | null> {
  const t = plano(texto), hay = lineasDe(d), quien = clienteDe(d), montos = montosDe(soloTrabajo(texto, quien.nombre)), e = extrasEn(d);
  if (enDolares(texto)) return null;
  const poner = (x: Extras): Datos => ({ ...d, extras: JSON.stringify(x) });
  const nota = /\b(nota|note|garantia|warranty|plazo|forma de pago|adelanto|deposit)\b/.test(t), contacto = telefonoEn(texto) || correoEn(texto);
  // «Ponga el cielo raso en 55 mil» changes the price of a line that is there; it does not add another.
  const cambiaPrecio = /^(?:y )?(?:pong|dej)\w*\s/.test(t) && montos.length === 1 && / (?:en|a|at) \S*\d/.test(t) && lineaNombrada(texto, hay) >= 0;
  if (!cambiaPrecio && /^(y )?(agreg|sum|anad|inclu|pong|add|also|include)\w*\s/.test(t) && !nota && !contacto && !ivaDicho(texto) && !DIAS_RE.test(texto)) {
    const mas = await leerLineas(texto.replace(/^\s*(?:y\s+)?\S+\s+(?:tambi[eé]n\s+|also\s+)?(?:(?:una?|otra|another|a)\s+(?:l[ií]nea|line)\s*(?:de|of|for|:)?\s*|(?:trabajo|work)\s*:\s*)?/i, ""), quien.nombre, ctx);
    return mas.length && hay.length + mas.length <= QUOTE_MAX_ITEMS ? conLineas(d, [...hay, ...mas]) : null;
  }
  // «Y una puerta en 25 mil»: one more line, not a new price for the one there is.
  if (/^(?:y|mas|tambien|ademas|and|plus|also) (?:una?|otr[oa]s?|unos|unas|\d+|an?|la|el|las|los)\s/.test(t) && montos.length && lineaNombrada(texto, hay) < 0) {
    const mas = await leerLineas(texto.replace(/^\s*(?:y|m[aá]s|tambi[eé]n|adem[aá]s|and|plus|also)\s+/i, ""), quien.nombre, ctx);
    return mas.length && hay.length + mas.length <= QUOTE_MAX_ITEMS ? conLineas(d, [...hay, ...mas]) : null;
  }
  if (/^(por favor )?(quit|elimin|borr|saqu|remov|delet|take off)\w*/.test(t)) {
    if (/\b(notas?|notes?)\b/.test(t)) return poner({ ...e, notas: "" });
    if (/\b(telefono|whatsapp|phone|correo|email)\b/.test(t)) { const tel = !/\b(correo|email)\b/.test(t); return { ...poner({ ...e, ...(tel ? { telefono: "" } : { correo: "" }) }), cliente: armarCliente(quien.nombre, tel ? "" : quien.telefono, tel ? quien.correo : "") }; }
    const i = lineaNombrada(texto, hay);
    return i >= 0 && hay.length > 1 ? conLineas(d, hay.filter((_, k) => k !== i)) : null;
  }
  const otro = /\b(?:el cliente|la clienta|the client|el nombre|the name|cliente|client)\b(?:\s+(?:es|is|se llama|por|a|to|now is))+\s*:?\s+(.{2,120})$/i.exec(texto)?.[1];
  if (otro && !montos.length) { const v = cliente.leer!(otro, ctx, d) as string; return cliente.validar!(v, d, ctx) ? null : { ...d, cliente: v }; }
  if (montos.length === 1) {
    const i = hay.length === 1 ? 0 : lineaNombrada(texto, hay), n = cantidadDicha(texto), modo = ivaDicho(texto);
    return i >= 0 ? { ...conLineas(d, hay.map((l, k) => (k === i ? { ...l, precio: montos[0], cantidad: n ?? l.cantidad } : l))), ...(modo ? { iva: modo } : {}) } : null;
  }
  if (montos.length > 1) return null;
  const n = cantidadDicha(texto);
  if (n) { const i = hay.length === 1 ? 0 : lineaNombrada(texto, hay); return i >= 0 ? conLineas(d, hay.map((l, k) => (k === i ? { ...l, cantidad: n } : l))) : null; }
  const modo = ivaDicho(texto);
  if (modo) return { ...d, iva: modo };
  if (nota || contacto || /\d{1,2}\s*(d[ií]as|days)\b/i.test(texto)) {
    const x = extrasDe(texto.replace(/^\s*(?:y\s+)?(?:agregue|agregar|ponga|poner|a[ñn]ada|incluya|add|include|cambie|change)\s+(?:que\s+|la\s+|el\s+|una\s+|the\s+|a\s+)?/i, ""), e);
    return poner(nota ? x : { ...x, notas: e.notas });
  }
  return null;
}

export default definirFlujo({
  id: "hacer_cotizacion",
  titulo: dicho("Cotización", "Quote"),
  description: "Hacer una cotización para un cliente del profesional: trabajos con precio, IVA, vigencia y notas. Entrega el PDF en la conversación. No es para quien quiere RECIBIR cotizaciones.",
  auth: "professional",
  pantalla: "cotizacion",
  confirmar: dicho("Crear cotización", "Create quote"),
  // Quien quiere que le coticen («quiero una cotización de pintura») publica una solicitud: eso no empieza aquí.
  empieza: /\b(hacer(le)?|hagale|haga(me)?|haz|crear|cree(me)?|armar|arme(me)?|preparar|prepare(me)?|generar|genere(me)?|make|create|prepare|write up|write|draft|put together)( me)?( a| an| una?| la| mi| my| otra| nueva| new){0,2} (cotizacion|proforma|presupuesto(?! (?:familiar|mensual|personal|semanal|del hogar|de (?:la|mi) casa|de gastos))|quote|estimate)\b|\b(quiero|necesito|ocupo|i want to|i need to|deseo) cotizar(le)?\b|^(?:una |otra |nueva |a |another |new )+(?:cotizacion|proforma|quote|estimate)$|^(cotizacion|proforma|quote|estimate) (para|for)\b|^cotizar(le)?\b|^(?:cotizacion|proforma|quote|estimate) .*(?:\d mil|\b\d{4,}|\bcolones|\bcada un[oa]|\beach)\b/,
  impide: async (_d, ctx) => (ctx.user && !ctx.user.isProfessional && !ctx.user.isAdminPro ? { text: di(ctx, "Las cotizaciones se hacen con un perfil profesional, y su cuenta todavía no lo tiene. Crearlo es gratis.", "Quotes are made with a professional profile, and your account does not have one yet. Creating it is free."), href: `${di(ctx, "", "/en")}/registro/profesional`, ctaLabel: di(ctx, "Crear mi perfil", "Create my profile") } : null),
  campos: (d) => [campoDocumento, lineas, ...filas(d).filter((l) => l.precio === null).map(campoDePrecio), cliente, iva, extras],
  documento: { campo: "documento", esSuyo: (id, ctx) => suyo("cotizacion", id, ctx) },
  corregir: corregirCotizacion,
  // A discount is not a line nor the price of one: it is said, never guessed.
  siempre: (t, d) => (/\b(?:descuento|rebaja|discount)\b/i.test(t) && /\d/.test(t) && lineasDe(d).length ? { datos: d, aviso: dicho('La cotización no lleva descuentos aparte. Dígame el precio ya rebajado del trabajo, por ejemplo: "la mano de obra es 35 mil".', 'The quote has no separate discounts. Tell me the reduced price of the work, for example: "labor is 35,000".') } : null),
  review: (d, ctx) => {
    const t = totalesDe(d), e = extrasEn(d), en = ctx.locale === "en", sin = d.iva === "exento";
    return [
      ...(sin ? [] : [{ label: "Subtotal", value: colones(t.base) }, { label: en ? "VAT (13%)" : "IVA (13 %)", value: colones(t.iva) }]),
      { label: sin ? (en ? "Total, no VAT" : "Total, sin IVA") : "Total", value: colones(t.total) },
      { label: en ? "Valid for" : "Vale por", value: en ? `${e.dias} ${e.dias === 1 ? "day" : "days"}` : `${e.dias} ${e.dias === 1 ? "día" : "días"}` },
    ];
  },
  async execute(d, ctx) {
    const en = ctx.locale === "en", hay = lineasDe(d), c = clienteDe(d), e = extrasEn(d);
    if (!hay.length || hay.some((l) => l.precio === null)) return { ok: false, error: en ? "A price is missing." : "Falta un precio.", campos: ["lineas"] };
    const r = await servidorDeDocumentos.guardarCotizacion({
      documentId: txt(d.documento), clientName: c.nombre, clientPhone: e.telefono, clientEmail: e.correo, title: "", taxMode: txt(d.iva), validDays: e.dias, notes: e.notas,
      items: hay.map((l) => ({ description: l.descripcion, quantity: l.cantidad, unit_price: l.precio })),
    }, ctx);
    if (!r.ok) return { ok: false, error: r.error };
    return {
      ok: true, href: `${en ? "/en" : ""}/dashboard/profesional?tab=quotes`, ctaLabel: en ? "See my quotes" : "Ver mis cotizaciones",
      text: en ? `Done. Quote No. ${r.numero} for ${c.nombre} is ${colones(totalesDe(d).total)}. If you want to change something, just tell me and I'll update it.` : `Listo. La cotización N.º ${r.numero} para ${c.nombre} es de ${colones(totalesDe(d).total)}. Si quiere cambiar algo, dígamelo y la actualizo.`,
      archivo: { name: r.archivo, mime: "application/pdf", generar: { tipo: "cotizacion", datos: { id: r.id } } },
    };
  },
});
