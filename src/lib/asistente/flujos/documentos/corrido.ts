import { mayuscula, plano, sinPunto } from "./_comun";
import { clasificarNombre, pareceCargo } from "./nombres";

/**
 * SEVERAL THINGS DICTATED WITHOUT PUNCTUATION (24-Dec-2026): «soy Ana Mora cajera estuve en la soda del 2017 al 2021 y después en el hotel».
 * The message is cut where another thing starts, so that each one is read by itself. Nothing is rewritten. Pure.
 */
/** Where another thing starts. Only words that open one: a cut in the wrong place would split a job in two. */
const EMPIEZA = [
  String.raw`(?<!(?:hasta|por|de|desde|que|y)\s)(?:y\s+)?(?:antes(?!\s+(?:de\s+(?:la|que)|\d{1,2}\s+en(?!\p{L})))|despu[eé]s(?!\s+de\s+(?!eso))|luego|ahora(?!\s+mismo)|actualmente)(?!\p{L})`,
  String.raw`(?<!(?:despu[eé]s|luego)\s)(?:y\s+)?(?:en|durante|por)\s+(?:la\s+)?pandemia`,
  String.raw`(?:y\s+)?desde\s+(?=(?:\p{L}+\s+(?:de\s+)?)?(?:19|20)\d{2}\s+(?:estoy|trabajo)(?!\p{L}))`,
  String.raw`(?:y\s+)?ah[ií]\s+(?=\p{L}+(?:aba|[ií]a)(?!\p{L}))`,
  String.raw`(?<!(?:al|el|de)\s)primero(?!\s+(?:de|que|\p{L}+[ae]ndo)(?!\p{L}))`,
  String.raw`(?:y\s+)?(?:estuve|trabaj[eé]|entr[eé]|empec[eé]|tengo\s+mi\s+propi[oa]|hice\s+comidas?)(?!\p{L})`,
  String.raw`(?:y\s+)?tengo\s+licencia(?!\p{L})`,
  String.raw`(?:and\s+)?(?:before\s+that|after\s+that|then|now(?!\s+and)|covid)(?!\p{L})`,
  String.raw`(?:and\s+)?(?:i\s+)?(?:worked\s+(?:at|for|as|from|in)|moved)(?!\p{L})`,
  String.raw`and\s+(?=since\s+\d{4})`,
  String.raw`(?:y\s+)?de\s+ah[ií]\s+(?=(?:me\s+fui|pas[eé])(?!\p{L}))`,
  String.raw`(?:y\s+)?me\s+(?:despidieron|echaron|liquidaron)(?!\p{L})`,
  String.raw`(?:y\s+)?desde\s+entonces(?!\p{L})`,
  String.raw`(?:(?:and|until)\s+)?(?:(?:i\s+)?got\s+(?:let\s+go|fired|laid\s+off)|they\s+(?:fired\s+me|let\s+me\s+go))`,
];
const CORTE = new RegExp(String.raw`(?<=[\p{L}\d,])(?<!(?<!\p{L})(?:I|i|yo))\s+(?=(?:${EMPIEZA.join("|")}))`, "giu");
/** «Con mi tío», «y», «then»: what comes before a verb and belongs with it. */
const SIN_NADA_AUN = /^(?:(?:y|and|then|luego|despu[eé]s|antes|ahora|i|yo)\b\s*)*(?:(?:con|with)\s+(?:mi|my|el|la)\s+\p{L}+|en\s+(?:la\s+)?pandemia|(?:19|20)\d{2})?$/iu;
const SOLO_EL_LUGAR = /^(?:(?:y|and)\s+)?(?:en|con)\s+(?!(?:la\s+)?pandemia)(?:\S+\s*){1,6}$/iu;
/** How a job ended: not a job, nor something done in it; its year is when that one ended. */
export const DESPIDO = /^(?:(?:y|and|until|then|luego|despu[eé]s)\s+)*(?:me\s+(?:despidieron|echaron|liquidaron)|(?:i\s+)?got\s+(?:let\s+go|fired|laid\s+off)|they\s+(?:fired\s+me|let\s+me\s+go))(?!\p{L})/iu;
/** A time without work, a move: neither is a job nor part of one. */
export const SIN_EMPLEO = /\b(?:pandemia|covid|sin (?:trabajo|empleo|brete)|desemplead[oa]|parad[oa]$|stopped working|out of work|unemployed|moved (?:down|here|back|to costa rica)|me (?:vine|pase|mude) (?:a vivir|para))\b/;
export function cortarCorrido(texto: string): string[] {
  if (texto.split(/\s+/).length < 7) return [texto];
  const partes: string[] = [];
  for (const x of texto.split(CORTE)) {
    // «En Constructora Tres Ríos estuve»: the place was said first, and the verb is its.
    if (partes.length && (SIN_NADA_AUN.test(partes.at(-1)!.trim()) || /^(?:estuve|trabaj)/iu.test(x) && SOLO_EL_LUGAR.test(partes.at(-1)!.trim()))) partes[partes.length - 1] = `${partes.at(-1)} ${x}`;
    else partes.push(x);
  }
  return partes;
}
/** What is said before starting to tell: «diay», «bueno mire», «so basically», «hi um». */
export const MULETILLAS = /^(?:(?:hola|buenas|hi|hello|hey|so|um+|uh+|well|yeah|okay|ok|basically|diay|idiay|bueno|mire|vea|pues|este|es que)(?![\p{L}])[\s,.]*)+/iu;
/** Fillers inside a dictation that hide a place or a length of time: «for like three years», «back in 2017». */
export const sinMuletillas = (t: string): string => t.replace(MULETILLAS, "").replace(/(?<!\p{L})(for|in)\s+(?:like|about|around)\s+(?=\d|(?:a|one|two|three|four|five|six|seven|eight|nine|ten)\s)/giu, "$1 ").replace(/(?<!\p{L})back\s+(?=in\s+(?:19|20)\d\d)/giu, "");
const ABRE = /^(?:(?:[Hh]ola|[Bb]uenas|[Hh]i|[Hh]ello)[,.]?\s+)?((?:[Mm]e llamo|[Mm]i nombre es|[Mm]y name is|(?:[Yy]o\s+)?[Ss]oy|I am|i am|I['’]?m|i['’]?m)\s+)?(?:(?:[Dd]o[ñn]a|[Dd]on|[Mm]rs?\.?|[Mm]s\.?)\s+)?(\p{Lu}[\p{Ll}'’-]+(?:\s+(?:(?:de|del|la)\s+)?\p{Lu}[\p{Ll}'’-]+){1,3})\s+(?=\p{Ll}|\d)/u;
/** What says that the job has been named and something else follows. */
const DESPUES_DEL_CARGO = /^(?:(?:y|and)\s+)?(?:(?:estuve|trabaj\p{L}+|entr[eé]|empec[eé]|tengo|con\s+mi|cocino|hago|desde|hace|i\s+worked|worked|since|for|self[- ]employed|freelance)(?!\p{L})|\d+\s+(?:a[ñn]os|years))/iu;
/** The name the message opens with, the position said right after it, and the rest. */
export function abreCorrido(texto: string): { nombre: string; puesto: string; resto: string } | null {
  const m = ABRE.exec(texto); if (!m) return null;
  const clase = clasificarNombre(m[2], !!m[1]); if (clase !== "nombre" && clase !== "duda") return null;
  const palabras = texto.slice(m[0].length).replace(/^(?:[Ss]oy|[Ii]['’]?m|[Ii] am)\s+(?:(?:una?|an?)\s+)?/, "").split(" ");
  // The shortest run of words that names a job, followed by something else.
  for (let n = 1; n <= 5 && n < palabras.length; n++) {
    const cargo = sinPunto(palabras.slice(0, n).join(" ")), sigue = palabras.slice(n).join(" ");
    if (DESPUES_DEL_CARGO.test(sigue) && pareceCargo(cargo) && !/\d/.test(cargo)) return { nombre: m[2], puesto: mayuscula(cargo), resto: sigue };
  }
  const resto = palabras.join(" "), primera = plano(palabras.slice(0, 3).join(" "));
  // Without «soy», only a job or a verb after it shows that those capitals were a person.
  if (!m[1] && /^(?:from|since|in|at|desde|de|del|en)$/i.test(palabras[0])) return null;
  return m[1] || pareceCargo(palabras[0]) || pareceCargo(palabras.slice(0, 2).join(" ")) || DESPUES_DEL_CARGO.test(resto) || /^(?:\p{L}+\s){0,2}(?:teacher|cook|tester|chef)\b/u.test(primera) ? { nombre: m[2], puesto: "", resto } : null;
}
/** «Entré a Dos Pinos en mayo del 2018», «y después en el comedor», «now at Encora as QA lead»: what opens the job, before its place. */
export const APERTURA = /^(?:(?:y|and)\s+)?(?:(?:(?:luego|despu[eé]s)\s+)?(?:entr[eé]|empec[eé])(?:\s+a\s+trabajar)?\s+(?:a|en)|(?:luego|despu[eé]s|ahora|actualmente|antes)\s+en|(?:(?:then|now|after\s+that|before\s+that)\s+)?(?:(?:19|20)\d{2}\s+)?(?:i\s+)?(?:started|joined)(?:\s+at)?|(?:now|then|after\s+that|before\s+that)\s+at|de\s+ah[ií]\s+(?:me\s+fui|pas[eé])\s+(?:a|para))\s+(?=\p{L})/iu;
/** «Con mi tío trabajé como 4 años»: with whom, before what they did. */
export const CON_QUIEN = /^(?:(?:y|and)\s+)?(?:con|with)\s+(?:mi|my)\s+\p{L}+\s+(?=(?:trabaj|estuve|i\s+worked|worked))/iu;
/** «Bueno mire, yo me llamo…»: the name said in the middle of a long dictation. */
export function nombreEnMedio(texto: string): { nombre: string; resto: string } | null {
  const m = /(?<![\p{L}])(?:(?:[Yy]o\s+)?[Mm]e llamo|[Mm]i nombre es|[Mm]y name is|[Mm]y names)\s+(\p{Lu}[\p{Ll}'’-]+(?:\s+\p{Lu}[\p{Ll}'’-]+){0,3})(?![\p{L}])/u.exec(texto);
  return m && m.index > 0 ? { nombre: m[1], resto: `${texto.slice(0, m.index)}. ${texto.slice(m.index + m[0].length)}` } : null;
}
