import type { Campo, Texto2, Valor } from "@/lib/asistente/flujos/tipos";
import type { ToolContext } from "@/lib/asistente/types";

/** Lo que comparten la cotización, el currículum y la carta hechos en la conversación. Puro. */
export const plano = (t: string) => t.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/\s+/g, " ").trim();
export const una = (t: string, max = 160) => t.replace(/\s+/g, " ").trim().slice(0, max);
export const mayuscula = (t: string) => (t ? t.charAt(0).toUpperCase() + t.slice(1) : t);
/** Dentro de una oración: «Cajera» → «cajera»; las siglas y las marcas se quedan igual. */
export const minus = (t: string) => (/^\p{Lu}{2}|^\p{Lu}\p{Ll}+\p{Lu}|^(?:Excel|Word|Outlook|Office|Microsoft|Google|Photoshop|Illustrator|Canva|Facebook|Instagram|Python|Java|Shopify|Uber|English|Spanish|French|German)\b/u.test(t) ? t : t.charAt(0).toLowerCase() + t.slice(1));
export const sinPunto = (t: string) => t.replace(/^[\s,.;:–-]+|[\s,.;:–-]+$/g, "").trim();
/** Los montos en colones de un texto en inglés llevan coma: con punto, ₡45.000 se lee como cuarenta y cinco. */
const conComas = (t: string) => t.replace(/₡\d{1,3}(?:\.\d{3})+(?!\d)/g, (m) => m.replace(/\./g, ","));
export const dicho = (es: string, en: string): Texto2 => ({ es, en: conComas(en) });
export const di = (ctx: Pick<ToolContext, "locale">, es: string, en: string) => dicho(es, en)[ctx.locale];
export const txt = (v: Valor | undefined) => (typeof v === "string" ? v : "");
export const lista = (v: Valor | undefined): string[] => (Array.isArray(v) ? v.filter((x): x is string => typeof x === "string") : []);
/** «¿Cuánto cuesta esto?» while the résumé or the letter is being made. */
export const PRECIO_DEL_DOCUMENTO = /^\W*(?:(?:y|and|eso|esto|ah|ok|bueno) )*(?:cuanto (?:cuesta|vale|cobran|sale|es)|es gratis|esto es gratis|tiene (?:algun )?costo|hay que pagar|how much (?:is|does)|is (?:it|this) free)\b.{0,30}$/;
export const ES_GRATIS = dicho("Es gratis: ni hacerlo ni descargar el PDF tiene costo.", "It is free: neither making it nor downloading the PDF costs anything.");
export const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
export const CORREO = /[^\s@,;<>()|]+@[^\s@,;<>()|]+\.[a-z]{2,}/i;

/**
 * El id del documento, desde antes de guardarlo: confirmar dos veces no hace dos,
 * y cambiar algo después de entregarlo actualiza el mismo. Sin etiqueta: no se
 * pregunta ni se muestra; de quién es lo comprueba el servidor al guardar.
 */
export const campoDocumento: Campo = {
  clave: "documento", tipo: "texto", obligatorio: false, conSesion: true, extraer: false, max: 36,
  etiqueta: dicho("", ""), pregunta: dicho("", ""),
  deLaCuenta: async () => crypto.randomUUID(),
  validar: (v) => (UUID.test(txt(v)) ? null : dicho("Documento no válido.", "Invalid document.")),
  mostrar: () => "",
};
/** Con qué se escribió el texto generado: si no cambió, no se escribe otra vez. */
export const campoBase: Campo = { clave: "base", tipo: "texto", generado: true, extraer: false, max: 20, etiqueta: dicho("", ""), pregunta: dicho("", ""), mostrar: () => "" };

/** Un nombre propio después de «para», «cliente» o «a nombre de». */
const NOMBRE = String.raw`((?:(?:[Dd]on|[Dd]oña|[Ss]r|[Ss]ra|[Ii]ng|[Ll]ic|[Mm]r|[Mm]rs|[Mm]s)\.?\s+)?\p{Lu}[\p{L}'’&-]*(?:\s+(?:(?:de|del|la|las|los|y|&)\s+)*\p{Lu}[\p{L}'’&-]*){0,5})`;
const NO_ES_NOMBRE = /^(enero|febrero|marzo|abril|mayo|junio|julio|agosto|septiembre|setiembre|octubre|noviembre|diciembre|lunes|martes|miercoles|jueves|viernes|sabado|domingo|january|february|march|april|may|june|july|august|september|october|november|december|monday|tuesday|wednesday|thursday|friday|saturday|sunday|navidad|christmas)\b/;
export function nombreTras(texto: string, antes: string): string {
  const m = new RegExp(String.raw`(?:^|[^\p{L}])(?:${antes})\s*:?\s+(?:(?:el|la|los|las|the)\s+)?(?:(?:se[ñn]ora?|client[ea]|doctora?|client|customer)\s+)?${NOMBRE}`, "u").exec(texto);
  const n = m ? sinPunto(m[1]) : "";
  return NO_ES_NOMBRE.test(plano(n)) ? "" : n;
}
/** «KAREN BLAKE» → «Karen Blake»: a name typed with the capitals on. «GRUPO ICE» or «VEGA S.A.» stay: those letters are the name. */
export const sinGritar = (t: string): string => {
  const w = t.trim().split(/\s+/);
  if (w.length < 2 || !/^[\p{Lu}'’. -]+$/u.test(t) || w.some((x) => x.length <= 3 && !/^(?:DE|DEL|LA|LAS|LOS|Y|DON|SR\.?|SRA|MR\.?|MRS|MS\.?|ANA|EVA|LUZ|PAZ|SOL|MAR|NOÉ|LEO|MAX|KIM|LEE|JOE|AMY|SUE|TOM|JIM|BOB|BEN|SAM|DAN|RON|RAY|ROY|IAN|MÍA|MIA|ZOE|GIL)$/u.test(x)) || /\b(?:LTDA|INC|LLC)\b|(?:^|\s)S\.?\s?(?:A|R\.?\s?L)\.?$/.test(t)) return t;
  return t.toLowerCase().replace(/(^|[\s'’-])(\p{L})/gu, (_x, a: string, b: string) => a + b.toUpperCase()).replace(/ (De|Del|La|Las|Los|Y)(?= )/g, (x) => x.toLowerCase());
};
/** «RECEPCIONISTA», «GUARDA DE SEGURIDAD» → «Recepcionista», «Guarda de seguridad»: a position typed with the capitals on. Letters that are a name («CEO», «DJ», «RR.HH.») stay. */
const SIGLA = /^(?:CEO|CFO|CTO|COO|DJ|VJ|MC|TI|IT|HR|RR|HH|RRHH|QA|UX|UI|UX\/UI|SEO|SEM|POS|PLC|CNC|GPS|BI|SAP|SQL|AWS|EMT|RN|LPN|CPA|II|III|IV|B1|B2|B3|C1|C2|INA|CCSS|KFC|ICE|TV|AC|PC|PCS|AI|IA|3D|2D|HVAC)$/;
export const cargoSinGritar = (t: string): string => {
  if (!/^[\p{Lu}\d'’./, -]+$/u.test(t) || t.replace(/[^\p{L}]/gu, "").length < 5) return t;
  const w = t.trim().split(/\s+/).map((x) => (SIGLA.test(x.replace(/[.,]/g, "")) ? x : x.toLowerCase())).join(" ");
  return w.charAt(0).toUpperCase() + w.slice(1);
};
/** «Me llamo Laura Jiménez», «soy Karla Mora»: the person's name, never a position. */
export function nombrePropio(t: string): string {
  const m = /^\s*(?:(?:hola|buenas|hi|hello)[,.\s]+)?(?:me llamo|mi nombre(?: completo)? es|my (?:full )?name is)\s+([\p{L}'. -]{3,60}?)\s*[.!]?\s*$/iu.exec(t) ?? /^\s*(?:(?:[Hh]ola|[Bb]uenas|[Hh]i|[Hh]ello)[,.\s]+)?(?:[Ss]oy|[Ii] am|[Ii]['’]?m)\s+(\p{Lu}\p{Ll}+(?:\s+(?:de |del |la )?\p{Lu}\p{Ll}+){1,3})\s*[.!]?\s*$/u.exec(t);
  return m ? sinGritar(m[1].trim()).replace(/(^|\s)(\p{Ll})(?=\p{L}{2})/gu, (x, a: string, b: string) => (/^(?:de|del|la|las|los|y)$/.test(x) ? x : a + b.toUpperCase())) : "";
}
/** «a, b y c» → [A, B, C]. */
export const partes = (t: string) => t.split(/[,;\n•]|\s+(?:y|e|and)\s+/i).map((x) => mayuscula(sinPunto(x.replace(/^(?:y|e|and)\s+/i, "")))).filter(Boolean);

/** "a cashier", "an electrician"; un puesto en plural o que ya trae artículo queda igual. */
export const conArticulo = (puesto: string) => /^(?:an?|the)\s|(?<!s)s$/i.test(puesto) ? puesto : `${/^(?:[aeio]|u(?!ni|se))/i.test(puesto) ? "an" : "a"} ${puesto}`;
