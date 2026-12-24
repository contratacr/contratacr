import { certezaDe } from "@/lib/asistente/objetivo";
import { lugarDe } from "@/lib/asistente/tools/buscar/entender";
import { mayuscula, plano, sinGritar, sinPunto } from "./_comun";

/** A NAME, A POSITION OR A PLACE, by how it is written (24-Dec-2026). When it can be two of them, it says so and it is asked. Pure. */
const CAPITALES = /^\p{Lu}[\p{L}'’.-]+(?:\s+(?:(?:de|del|la|las|los|y|da|von|van)\s+)*\p{Lu}[\p{L}'’.-]*){1,4}$/u;
/** Words that only name a job, in either language, with their endings. */
const CARGO = /\b(?:cajer[oa]|meser[oa]|saloner[oa]|cociner[oa]|chofer|guarda|vigilante|oficial de seguridad|bodeguer[oa]|misceláne[oa]|miscelane[oa]|mucama|niner[oa]|asistente|auxiliar|ayudante|secretari[oa]|recepcionista|vendedor[a]?|dependient[ea]|soldador[a]?|electricista|plomer[oa]|fontaner[oa]|carpinter[oa]|albanil|pintor[a]?|jardiner[oa]|mecanic[oa]|tecnic[oa]|operari[oa]|supervisor[a]?|gerente|administrador[a]?|contador[a]?|ingenier[oa]|abogad[oa]|enfermer[oa]|doctor[a]?|maestr[oa]|profesor[a]?|docente|estilista|barber[oa]|manicurista|panader[oa]|repostero|repostera|carnicer[oa]|bartender|barista|chef|sous|cook|waiter|waitress|server|host|hostess|cashier|clerk|driver|guard|nanny|babysitter|housekeeper|maid|cleaner|janitor|receptionist|secretary|assistant|manager|supervisor|teacher|instructor|tutor|coach|nurse|caregiver|accountant|engineer|developer|designer|analyst|agent|representative|technician|mechanic|electrician|plumber|carpenter|welder|painter|gardener|mensajer[oa]|repartidor[a]?|promotor[a]?|agente|operador[a]?|guia|dj|dishwasher|busser|porter|concierge|lifeguard|salonera|costurera|modista|empacador[a]?|peon|guest|front desk|call center|customer|community|sales|head|bell ?boy|farmaceutic[oa]|programador[a]?|disenador[a]?|analista|encargad[oa]|jefe|jefa|coordinador[a]?|director[a]?|fotograf[oa]|entrenador[a]?|traductor[a]?|psicolog[oa]|nutricionista|esteticista|masajista|cuidador[a]?|empleada domestica|therapist|landscaper|handyman|bookkeeper|editor|writer|photographer|trainer|translator|captain|crew|deckhand|guide|data entry|real estate|ama de casa)\b|^(?:diseno|ventas|contabilidad|atencion|servicio|mercadeo|marketing|administracion|recursos humanos) /;
/** «Javier», «Rivera», «Vicente»: an ending that jobs have and names have too. */
const TERMINA_COMO_CARGO = /^(?!(?:motor|tractor|sector|monitor|exterior|interior|dinero|enero|febrero|ventanera)$).*(?:er[oa]|[dts]or[a]?|ista|ante|ente|ari[oa]|er|ist|ian|man|woman)$/;
const LUGAR = /^(?:(?:el|la|los|las|the)\s+)?(?:almacen(?:es)?|hotel|hostal|hostel|bar|soda|super(?:mercado)?|minisuper|restaurante?|cafe|cafeteria|casa|clinica|hospital|tienda|panaderia|escuela|colegio|liceo|bufete|taller|farmacia|ferreteria|empresa|grupo|corporacion|banco|cooperativa|constructora|distribuidora|importadora|finca|hacienda|villas?|cabinas|resort|spa|gimnasio|gym|estudio|studio|salon|barberia|pizzeria|marisqueria|heladeria|libreria|optica|laboratorio|agencia|inmobiliaria|municipalidad|universidad|instituto|ministerio|pulperia|abastecedor|maxi|mega|pali|walmart|kfc|mcdonald'?s|automercado|servicentro|gasolinera|bomba|centro|condominio|residencial|playa|club|call center)\b/;
const NEGOCIO = /\b(?:s\.?a\.?|s\.?r\.?l\.?|ltda|inc|llc|corp|group|bar|grill|hotel|resort|studio|restaurant|cafe|coffee|bakery|market|store|shop|spa|school|clinic|divers|tours|rentals|villas|inn|lodge|foods|services)\.?$/;
/** Employers of a single word. */
const MARCA = /^(?:walmart|pali|kfc|mcdonald'?s|automercado|subway|starbucks|amazon|intel|teletica|pequeno mundo|maxi ?pali)$/;
export const pareceCargo = (t: string): boolean => { const x = plano(sinPunto(t)); return CARGO.test(x) && !LUGAR.test(x) || x.split(" ").length <= 3 && !LUGAR.test(x) && !NEGOCIO.test(x) && !CAPITALES.test(sinPunto(t)) && (TERMINA_COMO_CARGO.test(x.split(" ")[0]) || TERMINA_COMO_CARGO.test(x.split(" ").at(-1)!)); };
export const pareceLugar = (t: string): boolean => { const o = sinPunto(t), x = plano(o); return MARCA.test(x) || !CARGO.test(x.replace(/^(?:el|la|the)\s+/, "")) && (LUGAR.test(x) && /\s\S/.test(x) && /\s\p{Lu}|^\p{Lu}\S*$/u.test(o) || NEGOCIO.test(x) && x.includes(" ") || CAPITALES.test(o) && !x.split(" ").some((w) => TERMINA_COMO_CARGO.test(w))); };
/** «Soda la esquina», «un supermercado», «Palí»: a place of work, with or without capitals. */
export const empleador = (t: string): boolean => { const o = sinPunto(t), x = plano(o).replace(/^(?:una?|an?) /, ""); return MARCA.test(x) || LUGAR.test(x) && !/^(?:casas?|centro|estudio|banco|bar) (?:y|and)\b/.test(x) || pareceLugar(o) && !lugarDe(o) || /mercad|\b(?:oficina|office|bakery|company|warehouse|factory|fabrica|school)\b/.test(x); };
/** «Yorleny Vargas» is a name; «Head Chef», a position; «Javier Rivera» or «Yoga Teacher» on their own can be either. null = it is not written as a name. */
export function clasificarNombre(t0: string, /** «Soy Warner Jiménez»: they said it is who they are, so «Warner» is not a verb. */ presentado = false): "nombre" | "cargo" | "duda" | null {
  const t = sinPunto(t0); if (!CAPITALES.test(t)) return null;
  const x = plano(t); if (LUGAR.test(x) || NEGOCIO.test(x) || !presentado && !/ [a-z]+(?:ez|az|iz)$/.test(x) && /^[a-z]{3,}(?:ar|er|ir)\s/.test(x) && !/^(?:javier|walter|roger|oscar|omar|cesar|esther|edgar|jennifer|oliver|heather|tyler|carter|parker|hunter|cooper|spencer|peter|alexander|christopher|skyler|amir|samir|vladimir|pilar|baltazar)\b/.test(x)) return null;
  if (CARGO.test(x)) return "cargo";
  if (x.split(" ").some((w) => TERMINA_COMO_CARGO.test(w))) return "duda";
  return certezaDe(t) === "segura" ? "duda" : "nombre";
}
/** «Flor», «Rosa», «Pilar»: a first name that is also a thing. */
const DE_PILA = /^(?:flor|rosa|pilar|luz|marina|sol|mar|paz|estrella|jazmin|violeta|margarita|azucena|iris|dalia|perla|gema|celeste|aurora|gloria|victoria|esperanza|angel|leon|rose|lily|daisy|ruby|jade|amber|grace|hope|joy|mark|bill|rob|chip|cliff|dean|grant|reed|will)\s/;
const TRATO = /^(?:do[ñn]a|don|se[ñn]ora?|sra?\.?|licda?\.?|ing\.?|mrs?\.?|ms\.?|miss)\s+(?=\p{L}{2,}(?:\s+(?:(?:de|del|la|los)\s+)*\p{L}{2,}){0,3}$)/iu;
/** «Me llamo KAREN BLAKE» → «KAREN BLAKE». */
export const sinPresentar = (t: string): string => t.replace(/^\s*(?:me llamo|mi nombre es|(?:yo )?soy|my name is|i am|i['’]?m)\s+/i, "");
/** Who a paper is for, alone in the message: «doña Flor Arias», «FLOR ARIAS», «Mark Reed». "" = it is not a person. */
export function personaSola(t0: string): string {
  const t = sinPunto(t0), n = clasificarNombre(t);
  return TRATO.test(t) ? sinGritar(t.replace(/^\p{Ll}/u, (c) => c.toUpperCase())) : n === "nombre" || n === "duda" && DE_PILA.test(`${plano(t)} `) ? sinGritar(t) : "";
}
const OFICIO_SOLO = new RegExp(String.raw`^(?:(?:soy|somos|trabajo (?:de|como)|yo|i m|im|i am|we are|as|como|de|es|es un|un|una|an?|the) )*(?:(?:house|pool|window|tree|office|home|carpet|roof) )?${CARGO.source.split("|^")[0].slice(2)}(?: (?:de|en) [a-z ]{3,30}| (?:residencial|industrial|profesional|independiente|certificad[oa]|general|automotriz|a domicilio))?$`);
const RUBRO_CON_NOMBRE = /^(?:\p{L}+er[ií]a|soda|taller|hotel|bar|restaurante|ferreter[ií]a|cl[ií]nica|farmacia|minis[uú]per|supermercado|cabinas|gimnasio|sal[oó]n|constructora|bufete)\s+(?:(?:La|El|Los|Las|la|el|los|las|Don|Do[ñn]a)\s+)\p{Lu}[\p{L}'’-]+(?:\s+\p{L}+){0,3}$/iu;
/** «Pintor», «soy Natalia de SolTec», «Cerrajería La Llave»: who somebody is, never a work with a price. */
export function presentacionSola(t0: string): "oficio" | "negocio" | null {
  const t = sinPunto(t0), x = plano(t).replace(/['’]/g, " ");
  if (/\d|,/.test(t) || x.split(" ").length > 7) return null;
  if (/^(?:hola |buenas |hi |hello )?(?:yo )?(?:soy|somos|i m|im|i am|we are|we re|this is|le habla) \S/.test(x)) return "oficio";
  return OFICIO_SOLO.test(x) && !/^(?:server|host|guard|sales|customer|head|crew|director|guest|agent|assistant)\b/.test(x) ? "oficio" : RUBRO_CON_NOMBRE.test(t) && /\s\p{Lu}/u.test(t) || / (?:s\.?a\.?|s\.?r\.?l\.?|ltda|inc|llc)$/.test(plano(t0.trim())) ? "negocio" : null;
}
/** «Brandon Hill, bartender»: the name and what comes after it. */
const DE_CORRIDO = /^\s*(?:(?:hola|buenas|hi|hello)[,.\s]+)?(?:me llamo|mi nombre es|my name is|name['’]?s|yo soy|soy|i am|i['’]?m)\s+(\p{L}[\p{L}'’-]+(?:\s+(?:\p{L}{1,2}\.|\p{L}[\p{L}'’-]*)){1,4}?)\s+(?:(?:y|e|and|pero|but)\s+)?(?=(?:yo\s+)?(?:trabaj[eéoa]|he\s+trabajado|tengo|vivo|busco|quiero|ocupo|necesito|soy|estudi[eéo]|s[eé]|hablo|fui|estuve|limpi|cocin|cuid|manej|i\s+(?:worked|work|live|am|have|studied|speak|want|need|was|clean|cook|used)|i['’]?(?:m|ve)|worked)(?!\p{L}))/iu;
export function nombreYResto(t: string): { nombre: string; resto: string } | null {
  // By voice, with no comma: «me llamo Zaida Mora y yo trabajé cuidando…».
  const v = DE_CORRIDO.exec(t);
  if (v && !CARGO.test(plano(v[1])) && !/^(?:una?|an?|the|de|del|from|muy|very|la|el)\s|\s(?:y|e|and|pero|but)$/i.test(v[1])) return { nombre: v[1].split(/\s+/).map((w, i) => (i && /^(?:de|del|la|las|los|y)$/i.test(w) ? w.toLowerCase() : /^\p{Lu}{2,}$/u.test(w) ? w.charAt(0) + w.slice(1).toLowerCase() : mayuscula(w))).join(" "), resto: t.slice(v[0].length) };
  const m = /^\s*(?:(?:hola|buenas|hi|hello)[,.\s]+)?(?:(?:me llamo|mi nombre es|my name is|name['’]?s|name is|nombre\s*:?|name\s*:?|yo soy|soy|i am|i['’]?m|this is)\s+)?([^,.;:\n\d|–—]{4,60}?)\s*[,;|–—\n]\s*(\S[\s\S]*)$/iu.exec(t); if (!m) return null;
  const n = clasificarNombre(m[1], /^\s*(?:(?:hola|buenas|hi|hello)[,.\s]+)?(?:me llamo|mi nombre|my name|yo soy|soy|i am|i['’]?m)\s/i.test(t)); return (n === "nombre" || n === "duda") && !/^\p{Lu}\p{Ll}+ \p{Lu}/u.test(m[2]) ? { nombre: sinGritar(sinPunto(m[1])).replace(/^(?:do[ñn]a|don|lic(?:da)?\.?|sra?\.?|mrs?\.?|ms\.?)\s+(?=\p{Lu}\S+\s)/iu, ""), resto: m[2] } : null;
}
