import type { Campo, Datos } from "@/lib/asistente/flujos/tipos";
import { CORREO, dicho, mayuscula, plano, sinPunto, txt, una } from "./_comun";
import { telefonoEn } from "./lineas";

/** «EL TELÉFONO ESTÁ MAL», without the new one: what is wrong stops counting and the right one is asked. Shared by the documents. Pure. */
export type Dato = "telefono" | "correo" | "nombre" | "puesto" | "cliente" | "precio" | "fechas" | "lugar";
const DATOS: [Dato, RegExp][] = [
  ["telefono", /\b(?:tel\w*|cel\w*|whats?\s?app|numero(?: de (?:tel\w*|cel\w*))?|phone(?: number)?|cell(?: phone)?|number)\b/], ["correo", /\b(?:correo|e ?-?mail)\b/],
  ["precio", /\b(?:precio|monto|costo|price|amount|cost)\b/], ["fechas", /\b(?:anos|fechas?|years|dates?)\b/], ["cliente", /\b(?:client[ea]|client|customer)\b/], ["puesto", /\b(?:puesto|cargo|oficio|position|job title)\b/], ["lugar", /\b(?:lugar|empresa|place|company)\b/], ["nombre", /\b(?:nombre|name|apellidos?|last name)\b/],
];
const MAL = /^(?:(?:no|ay|uy|perdon|disculpe|pero|but|sorry|wait|espere|actually|creo que|i think|oh|y|and)[\s,.]+)*(?:(?:el|la|los|las|mi|mis|su|the|my|his|her|their|ese|esa|that)\s+)?([a-z][a-z -]{2,45}?)\s+(?:(?:que puse |i gave )?(?:esta|estan|is|are|was|were|quedo|salio)\s+(?:mal|equivocad[oa]s?|incorrect[oa]s?|wrong|incorrect|not right|not correct|mal escrit[oa]s?|misspelled)|no\s+(?:es|son|esta|estan)\s+(?:correct[oa]s?|ese|esa|esos|esas|asi|bien)|(?:isn'?t|is not|are not|aren'?t)\s+(?:right|correct))\b/;
/** What they say is wrong, and the words that named it. */
export function loQueEstaMal(texto: string): { dato: Dato; que: string; resto: string } | null {
  const t = plano(texto).replace(/[¡!]/g, ""), m = MAL.exec(t); if (!m) return null;
  const d = DATOS.find(([, r]) => r.test(m[1]));
  return d ? { dato: d[0], que: m[1], resto: t.slice(m[0].length).replace(/^[\s,.;:]+/, "") } : null;
}
export const campoCorrige: Campo = { clave: "corrige", tipo: "texto", generado: true, extraer: false, max: 12, etiqueta: dicho("", ""), pregunta: dicho("", ""), mostrar: () => "" };
const PIDE = { telefono: dicho("¿Cuál es el teléfono correcto?", "What is the right phone number?"), correo: dicho("¿Cuál es el correo correcto?", "What is the right email?"), nombre: dicho("¿Cómo se escribe el nombre completo?", "How is the full name written?") };
type Pedido = keyof typeof PIDE;
export const seVuelveAPedir = (d: Dato): d is Pedido => d in PIDE;
export const campoCorreccion: Campo = {
  clave: "correccion", tipo: "texto", obligatorio: false, extraer: false, max: 160, etiqueta: dicho("Dato por corregir", "Detail to correct"), aplica: (d) => !!d.corrige,
  pregunta: (d) => PIDE[txt(d.corrige) as Pedido] ?? dicho("¿Cómo debe quedar?", "What should it say?"), leer: () => null, mostrar: () => "",
  noEntendi: dicho("Escríbalo completo, por ejemplo: 8888 1234.", "Write it in full, for example: 8888 1234."),
};
/** The value they gave for what was wrong. */
export function valorCorrecto(dato: string, texto: string): string {
  if (dato === "telefono") return telefonoEn(texto);
  if (dato === "correo") return CORREO.exec(texto)?.[0].toLowerCase() ?? "";
  const n = una(sinPunto(texto.replace(/^\s*(?:es|is|it'?s|me llamo|mi nombre es|my name is|se escribe|soy)\s+/i, "")), 80);
  return /^\p{L}[\p{L}'’. -]{2,}$/u.test(n) && n.split(" ").length <= 6 ? mayuscula(n) : "";
}
export const sinCorregir = (d: Datos): Datos => { const { corrige: _, correccion: __, ...x } = d; void _; void __; return x; };
