import { juntarMonto, numerosEnteros } from "@/lib/quote-ai";
import type { Datos } from "@/lib/asistente/flujos/tipos";
import { plano, sinPunto, txt, una } from "./_comun";
import { ivaDicho, type LineaC } from "./lineas";

/**
 * A CHANGE THAT WAS NOT APPLIED IS NEVER FORGOTTEN (24-Dec-2026): «el inodoro mejor a 38» stays pending, and the quote cannot be
 * confirmed, until what it asked for shows in the quote or the person says to leave it as it is. Another change (the VAT, another line)
 * does not settle it. Pure; the engine runs it after every turn (`Flujo.conserva`).
 */

/** The only words that leave it as it is: never a message that merely has a «no» in it. */
const DEJAR = /^(?:(?:no|mejor|bueno|ok|si|esta bien|no gracias) )*(?:(?:dej[ae](?:l[oa]|mosl[oa])?|dejarl[oa]|dejar)(?: (?:asi|como esta|como estaba|igual))?(?: nomas)?|igual|asi|asi esta(?: bien)?|no importa|olvidel[oa]|olvidal[oa]|no|ninguno|leave (?:it|that)(?: (?:as it is|as is|like that))?|forget (?:it|that)|it(?: is|s| s) fine|as (?:it )?is)$/;
/** Said to finish, not to change: it does not join what is pending. */
const TERMINAR = /^(?:listo|ya|termine|terminar|eso es todo|nada mas|done|that(?: is| s|s) (?:it|all)|finish(?:ed)?|confirmar?|confirm|crear(?: la)? cotizacion|create(?: the)? quote)$/;

/** Between one pending change and the next, as the question quotes them. */
const SEPARA = '"; "';

/** Words about a price or a count, and terms that are a note even with a number in them. */
const DE_PRECIO = /\b(?:mejor|queda\w*|sale|cobr\w*|precio|sub[ae]\w*|baj[ae]\w*|better|make (?:it|the)|price|charge|costs?|instead)\b.*\d|\b(?:a|en|at|to) \d{2,}|\bson \d+/;
const MONTO = /\d ?mil(?![\p{L}])|[₡$] ?\d/u;
const DE_NOTA = /\b(?:nota|note|garantia|warranty|adelanto|anticipo|deposit|pag[oa]\w*|payment|pay\w*|sinpe|transferencia|cuenta|iban|dias?|days?|semanas?|weeks?|mes(?:es)?|months?|incluye\w*|includes?|entreg\w*|delivery|descuento|discount)\b/;

/** What can change the total or the work: only that survives another change. A «sí, confirmo» or a name not taken does not. */
const CAMBIA = /\d|\b(?:quit\w*|cambi\w*|agreg\w*|sum[ea]\w*|gratis|regal\w*|rebaj\w*|descuent\w*|mejor|iva|impuesto|incluye\w*|free|discount|remove|change|add|drop|vat|tax|better|includes?|mil|medio|docena)\b/;

const GRATIS = /\b(?:gratis|regal\w*|sin costo|de cortesia|for free|no charge|free of charge)\b/;

const notasDe = (d: Datos): string[] => { try { return String(JSON.parse(txt(d.extras) || "{}").notas ?? "").split("\n").filter(Boolean); } catch { return []; } };

const cifras = (t: string): number[][] => [...juntarMonto(numerosEnteros(t.toLowerCase())).matchAll(/(\d+(?:[.,]\d+)*)\s*(mil|k|thousand|mill[oó]n(?:es)?|million)?(?![\p{L}\d])/gu)].map((m) => {
  const n = Number(/^\d{1,3}(?:[.,]\d{3})+$/.test(m[1]) ? m[1].replace(/[.,]/g, "") : m[1].replace(",", ".")), por = !m[2] ? 1 : /^mill/.test(m[2]) ? 1e6 : 1000;
  // «A 38», of a price, is thirty-eight thousand.
  return por > 1 ? [n * por] : n < 1000 ? [n, n * 1000] : [n];
});

/** What this turn changed: prices and quantities of new or edited lines, the days it is valid and the discount. */
function cambiado(antes: Datos, despues: Datos, lineas: (d: Datos) => LineaC[]): Set<number> {
  const viejas = lineas(antes), sale = new Set<number>();
  for (const l of lineas(despues)) {
    const v = viejas.find((x) => plano(x.descripcion) === plano(l.descripcion) && x.cantidad === l.cantidad && x.precio === l.precio);
    if (v) continue;
    const de = viejas.find((x) => plano(x.descripcion) === plano(l.descripcion));
    if (l.precio !== null && (!de || de.precio !== l.precio)) sale.add(l.precio);
    if (!de ? l.cantidad > 1 : de.cantidad !== l.cantidad) sale.add(l.cantidad);
  }
  const dias = (d: Datos) => Number(/"dias":(\d+)/.exec(txt(d.extras))?.[1] ?? 0);
  if (dias(despues) !== dias(antes)) sale.add(dias(despues));
  if (despues.rebaja_de !== antes.rebaja_de) { const n = parseFloat(txt(despues.rebaja_de)); if (n) sale.add(n); }
  return sale;
}

/** null = the turn is fine as it is. */
export function conPendiente(antes: Datos, despues: Datos, texto: string, lineas: (d: Datos) => LineaC[]): Datos | null {
  if (antes.documento !== despues.documento) return null;
  const t = plano(sinPunto(texto)), datos: Datos = { ...despues };
  let cambia = false;
  // Left as it is only when they say so.
  if (despues.pendiente === "igual" && antes.pendiente !== "igual") {
    if (DEJAR.test(t)) return null;
    delete datos.pendiente; cambia = true;
  }
  // A price said that ended up in the note («pintar la cocina mejor en 95»): the total would ignore it, so it is pending, not a note.
  const viejas = notasDe(antes), nuevas = notasDe(datos).filter((x) => !viejas.includes(x)), precios = nuevas.filter((x) => { const p = plano(x); return (DE_PRECIO.test(p) || MONTO.test(x.toLowerCase())) && !DE_NOTA.test(p) && !/no esta sumado en el total|not included in the total/.test(p) && !/^(?:nota|note)\b/.test(t) && !cifras(x).every((v) => v.some((n) => cambiado(antes, datos, lineas).has(n))); });
  if (precios.length) {
    datos.extras = JSON.stringify({ ...JSON.parse(txt(datos.extras)), notas: notasDe(datos).filter((x) => !precios.includes(x)).join("\n") });
    datos.sin_aplicar = una([...(antes.pendiente === "igual" ? [] : txt(antes.sin_aplicar).split(SEPARA)), ...precios.map((x) => sinPunto(x))].filter(Boolean).join(SEPARA), 600);
    delete datos.pendiente;
    return datos;
  }
  const habia = antes.pendiente === "igual" ? "" : txt(antes.sin_aplicar);
  // Nothing of the quote changed: a figure said while another change was pending, or something said to go free, was not applied either.
  const dicho = sinPunto(texto.trim()), sinEfecto = (!!habia && /\d/.test(t) && !/\d{4}[ -]?\d{4}/.test(dicho) || GRATIS.test(t) && !antes.sin_aplicar && lineas(antes).length > 0 && !lineas(antes).some((l) => l.precio === 0))
    && !/\?\s*$/.test(dicho) && !DEJAR.test(t) && !TERMINAR.test(t) && ["lineas", "iva", "rebaja_de", "rebaja", "extras", "cliente"].every((k) => JSON.stringify(antes[k]) === JSON.stringify(datos[k]));
  const nuevo = txt(datos.sin_aplicar), hay = sinEfecto && (!nuevo || habia.includes(nuevo)) ? dicho : nuevo;
  // A new one, after another was left as it was, is pending too.
  if (hay && hay !== txt(antes.sin_aplicar) && datos.pendiente === "igual" && !DEJAR.test(t)) { delete datos.pendiente; cambia = true; }
  if (!habia) {
    if (!sinEfecto || nuevo) return cambia ? datos : null;
    datos.sin_aplicar = una(hay, 600); delete datos.pendiente;
    return datos;
  }
  const nuevos = cambiado(antes, datos, lineas);
  // Each one on its own: what this turn covered goes, the rest stays.
  const resuelto = (x: string) => {
    const nums = cifras(x), modo = ivaDicho(x);
    return nums.length ? nums.every((v) => v.some((n) => nuevos.has(n))) : modo && x.split(/\s+/).length <= 5 ? datos.iva === modo : plano(txt(datos.extras)).includes(plano(x));
  };
  const faltan = habia.split(SEPARA).filter((x) => CAMBIA.test(plano(juntarMonto(numerosEnteros(x.toLowerCase())))) && !resuelto(x));
  if (!faltan.length) return cambia ? datos : null;
  // What this turn left unapplied joins the ones before (run twice on the same turn, it stays the same).
  const antiguos = habia.split(SEPARA), otros = hay.split(SEPARA).filter((x) => x && !antiguos.includes(x) && CAMBIA.test(plano(juntarMonto(numerosEnteros(x.toLowerCase())))) && !TERMINAR.test(plano(sinPunto(x))) && !DEJAR.test(plano(sinPunto(x))));
  const junto = una([...faltan, ...otros].join(SEPARA), 600);
  if (junto === nuevo && datos.pendiente === undefined) return cambia ? datos : null;
  datos.sin_aplicar = junto; delete datos.pendiente;
  return datos;
}
