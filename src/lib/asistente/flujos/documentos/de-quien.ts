import { plano, sinPunto } from "./_comun";

/**
 * WHAT IS GIVEN AWAY AND WHOSE PHONE IT IS (24-Dec-2026). Two things a quote asked again or put in the wrong place: a work the person said
 * goes free has a price, zero; and a phone belongs to whoever was being talked about right before it, number by number. Pure.
 */
const NO_IMPUESTO = String.raw`(?! (?:el |la |los |the |any )?(?:iva|impuesto|tax|vat|por adelantado|adelanto|antes|hasta|upfront|until|extra por))`;
const REGALO = new RegExp(String.raw`\b(?:regalad[oa]s?|de regalo|regalo|(?:se |le |les |te )?(?:lo |la |los |las )?regal(?:o|amos|e|aria)|(?:de |como |por )?cortesia|de regalia|gratis|gratuit[oa]s?|sin (?:ningun )?(?:costo|cobro|cargo|cobrar\w*)|(?:no|tampoco) (?:se |le |les |te |lo |la |los |las )*(?:voy a |vamos a )?cobr\w*${NO_IMPUESTO}|(?:va|van|corre|corren|eso|esa|ese|queda|quedan) por mi cuenta|(?:por|de) cuenta de la casa|(?:va|van|es|son|corre|corren|invita|queda|quedan|cortesia) (?:por|de) la casa|(?:va|van|es|son|queda|quedan|llev\w*|doy|damos|dejo|pong\w*|inclu\w*) de (?:feria|ñapa|napa)|(?:for|is|are|its|goes|go) free|free (?:of charge|with)|(?:at )?no (?:extra |additional )?(?:charge|cost)|free|complimentary|on (?:the house|me)|(?:ill |i will |we will |well )?throw(?:ing)? (?:in|it in|that in|them in)|(?:thrown|tossed) in|as a gift|(?:wont|will not|not going to|dont|do not|not|im not|never) (?:charge|charging)${NO_IMPUESTO})\b`, "g");
/** «Tax free», «free estimate», «visita gratis si acepta» are not a line that goes free. */
const NO_ES = /\b(?:tax|duty|hands|lead|oil|rust|stress|sugar|toll|gluten|dairy|lactose|nut|fat|smoke|pet|wire|hassle|worry|risk|maintenance|odou?r|chemical|debt|interest|fee|mold|bug|pest|feel) free\b|\bfree (?:estimate|quote|time|shipping zone|standing|range|from|to|hand)\b|\b(?:cotizacion|presupuesto|proforma|estimado|app|pagina|consulta|quote|estimate) (?:es |va |is )?(?:gratis|gratuit[oa]|free)\b|\b(?:canastas?|tarjetas?|cajas?|bolsas?|papel|envolturas?|empaques?|vales?|certificados?|cestas?|paquetes?|tiendas?|articulos|sets?|kits?|arreglos?|cupon(?:es)?|lazos?|desayunos?)(?: \w+)? (?:de|para) regalos?\b|\bno (?:trabaj\w*|hag\w*|hac\w*) (?:nada )?(?:gratis|regalad[oa])\b|\bregalo (?:corporativ\w*|empresarial\w*|navid\w*|personaliz\w*|sorpresa|de (?!l[ao]s? )|para)\b|\bya no (?:es|va|sera) (?:gratis|regalad[oa]|cortesia)\b|\b(?:not|isnt|no) (?:es |va )?(?:for )?(?:free|gratis|regalad[oa])\b/g;
const SI_COBRA = /\b(?:ya no (?:es|va|sera) (?:gratis|regalad[oa]|cortesia)|mejor (?:si )?(?:se |le |les )?(?:lo |la )?(?:cobr\w*|cotiz\w*)|si (?:se )?(?:la|lo|las|los)? ?cobro|(?:not|isnt) (?:for )?free|ill charge|no (?:es|va) (?:gratis|regalad[oa]))\b/;
/** «Si paga de contado, el traslado va gratis», «la primera vez»: it depends, so it is not decided for them. */
const DEPENDE = /\bsi es (?!grat|cortes|de regalo|regal|por|para)|\bsi (?!(?:el|la|los|las|eso|esa|ese|va|es|claro|senor\w*|gracias|le|se|les) )(?:\w+ ){0,3}?(?:pag|contrat|acept|compr|confirm|firm|decid|quier|pid|llev|hac|hag|son|es|esta|toma|cancel)\w*|\bif (?:you|they|he|she|we|the|it|paid|booked)\b|\b(?:al|por) (?:pagar|contratar|confirmar|firmar|la compra)\b|\ba partir de\b|\b(?:solo|solamente|unicamente|only) (?:si|if|dentro|en|for|within|in)\b|\b(?:primer[oa]?|first) (?:vez|visita|mes|ano|time|visit|month|year|dia|day)\b|\bwith (?:any|a) (?:purchase|contract)\b/;
/** Said around a gift, and never the name of another work. */
const RELLENO = /^(?:tambien|incluid[oa]s?|include[ds]?|bueno|parte|mismo|nada|gusto|hago|haria|final|extra|extras|adicional\w*|completamente|totalmente|usted|ustedes|cliente|clienta|client|customer|senora?|dona|quier\w*|puede|pong\w*|deje\w*|digo|diga|solo|solamente|just|also|well|will|would|going|make|goes|they|those|these|completely|totally|please|favor|entonces|then|precio|price|valor|linea|line|item|trabajo|work|servicio|service|regal\w*|cobr\w*|charg\w*|throw\w*|free|gratis|gratuit\w*|cortesia|cuenta|casa|costo|cost|cargo)$/;
const limpio = (t: string) => plano(t).replace(/['’]/g, "").replace(/\bñ/g, "n");
export const esRegalo = (t: string): boolean => { const x = limpio(t).replace(NO_ES, " "); return x.search(REGALO) >= 0; };
/** The answer to «how much?»: free, and with no condition. */
export const vaGratis = (t: string): boolean => esRegalo(t) && !DEPENDE.test(limpio(t));
/** The name of the work without «va de cortesía». */
export const sinRegalo = (t: string): string => {
  const corto = t.replace(/\s*[,:(–-]?\s*(?:(?:que\s+)?(?:se\s+)?(?:es|va|van|son|ser[ií]a|ir[ií]a|is|are|goes)\s+)?(?:(?:de\s+|como\s+)?(?:cortes[ií]a|regalo)|regalad[oa]s?|gratis|gratuit[oa]s?|sin\s+(?:costo|cobro|cargo)|free(?:\s+of\s+charge)?|for\s+free|(?:at\s+)?no\s+charge|complimentary|on\s+the\s+house|de\s+feria)(?:\s+(?:adicional|extra))?\)?(?=\s*(?:$|[,.;]))/giu, "").replace(/^\s*(?:(?:le|les|se)\s+(?:lo\s+|la\s+)?)?(?:regalo|regalamos)\s+/iu, "").trim();
  const sola = corto.replace(/^\s*(?:no|tampoco)\s+(?:(?:le|les|se|lo|la|voy\s+a)\s+)*cobr\p{L}*\s+(?:(?:nada\s+)?(?:por|de)\s+)?(?:(?:el|la|los|las)\s+)?/iu, "");
  return /\p{L}{3}/u.test(sola) && esRegalo(t) ? sinPunto(sola) : t;
};
const raices = (t: string) => new Set((limpio(t).match(/[a-z]{4,}/g) ?? []).filter((w) => !/^(?:para|como|este|esta|esto|unos|unas|with|from|that|this|them|todo|toda|gratis|regal\w*|cortesia|free|charge|costo|cobr\w*|cuenta|casa|cuanto|unidad|much|unit)$/.test(w)).map((w) => w.slice(0, 5)));
/** The lines without a price that the person said go free. `trozos`: the messages, with the question each short one answers. */
export function regaladas(descripciones: string[], trozos: string[]): boolean[] {
  const claves = descripciones.map(raices), libre = descripciones.map(() => false);
  // «La visita fue gratis», next to «Pintar la casa»: something else was named, so it is not about the work before it.
  const deOtraCosa = (p: string) => (p.replace(REGALO, " ").match(/[a-z]{4,}/g) ?? []).some((w) => !RELLENO.test(w));
  for (const trozo of trozos) {
    const dicho = limpio(trozo).replace(/^\s*\[[^\]]*\]/, (x) => x.replace(/[?¿]/g, " ")).replace(/[^.;,\n?]*\?/g, " , "), partes = dicho.split(/[.;,\n?\]]+|\s(?:y|and|pero|but)\s/).map((x) => x.trim()).filter(Boolean);
    partes.forEach((p, i) => {
      const cobra = SI_COBRA.test(p), da = !cobra && esRegalo(p); if (!cobra && !da) return;
      if (da && (DEPENDE.test(p) || i > 0 && /^(?:pero |y )?(?:si|if|cuando|when) /.test(partes[i - 1]!) && DEPENDE.test(partes[i - 1]!) || DEPENDE.test(partes[i + 1] ?? "") && /^(?:pero |y )?(?:si|if|solo|only|a partir) /.test(partes[i + 1] ?? ""))) return;
      const mejores = (t: string) => { const w = raices(t), n = claves.map((c) => [...c].filter((x) => w.has(x)).length), max = Math.max(0, ...n); return max ? n.flatMap((x, k) => (x === max ? [k] : [])) : []; };
      let suyas = mejores(p);
      // «El traslado y la limpieza van gratis»; «y la limpieza, esa va de regalo».
      if (!suyas.length && deOtraCosa(p)) return;
      if (!suyas.length) for (let k = i - 1; k >= 0 && !suyas.length; k--) { if (/\d/.test(partes[k]!) && !/^\[?a la pregunta/.test(partes[k]!)) break; suyas = mejores(partes[k]!); }
      else if (/\b(?:van|son|are|amb[oa]s|both|l[oa]s dos)\b/.test(p) && i > 0 && !/\d/.test(partes[i - 1]!)) suyas = [...suyas, ...mejores(partes[i - 1]!)];
      // The only work named, and nothing else it could be.
      if (!suyas.length && descripciones.length === 1) suyas = [0];
      for (const k of suyas) libre[k] = da;
    });
  }
  return libre;
}

const SOLTAR = /\b(?:waive[sd]?|regal\w*|no (?:le |les |se |te )?(?:voy a )?cobr\w*|sin (?:costo|cobrar\w*|cargo)|gratis|(?:va|corre) por (?:mi )?cuenta(?: mia)?|de cortesia|free|no charge|on (?:me|the house)|throw(?:ing)? in)\b/;
const CUANTAS: Record<string, number> = { un: 1, una: 1, uno: 1, one: 1, dos: 2, two: 2, tres: 3, three: 3 };
/** «La tercera va por cuenta mía», «waive one»: some units of a work go free. Which work, only when it cannot be another one. */
export function unidadesRegaladas(texto: string, lineas: { descripcion: string; cantidad: number; precio: number | null }[], nombrada: number): { i: number; n: number } | null {
  const t = limpio(texto);
  if (!SOLTAR.test(t) || DEPENDE.test(t) || SI_COBRA.test(t) || /\?\s*$/.test(t) || /\d{3}|[$₡%]/.test(t) || t.split(/\s+/).length > 14) return null;
  const ordinal = /\b(?:el|la|the) (?:segund[oa]|tercer[oa]?|cuart[oa]|quint[oa]|ultim[oa]|second|third|fourth|fifth|last)\b/.test(t);
  const dicho = /\b(un[ao]?|one|dos|two|tres|three|[1-9])\b(?! (?:mas|more)\b)/.exec(t)?.[1];
  const n = ordinal ? 1 : dicho ? CUANTAS[dicho] ?? Number(dicho) : 0;
  if (!n) return null;
  const varias = lineas.flatMap((l, k) => (l.cantidad > n && l.precio ? [k] : []));
  const i = nombrada >= 0 ? nombrada : varias.length === 1 ? varias[0]! : -1;
  return i >= 0 && varias.includes(i) ? { i, n } : null;
}

/** «El cliente no sé cómo se llama, póngalo sin nombre»: said where the works are asked, it is neither a work nor a change. */
export const NO_SE_EL_NOMBRE = /^(?:(?:el|la) client[ea] )?(?:no (?:se|sabemos) (?:como(?: se llama)?|(?:el|su) nombre)(?: (?:el|la) (?:client[ea]|senora?))?|i don ?t know (?:the|their|his|her) name)(?: (?:pongalo|dejelo|ponga|deje)(?: asi)?)?(?: sin nombre)?$|^(?:(?:pongalo|dejelo) )?(?:asi )?sin nombre(?: del cliente)?$/;
const PERSONA = /(?<!\p{L})(?:(?:[Yy]o\s+)?[Ss]oy|YO SOY|SOY|[Mm]e llamo|[Mm]i nombre es|[Ii]['’]?m|I am|[Mm]y name is|[Mm]y name['’]s|[Tt]his is)\s+(\p{Lu}\p{L}+(?:\s+\p{Lu}\p{L}+){0,3}(?:\s+(?:del Carmen|del Rosario|del Socorro|de los [AÁ]ngeles|de Jes[uú]s|de la O)(?:\s+\p{Lu}\p{L}+){0,2})?)(?!\p{L})/gu;
const SIN_NOMBRE = /\b(?:quit\w*|borr\w*|sin|no (?:pong\w*|inclu\w*|sal\w*)|remove|delete|without|leave out|(?:dont|do not) (?:put|include|show))\b.{0,14}\b(?:mi|my) (?:nombre|name)\b/;
/** The name somebody gave as theirs, when none of `sabidos` (their business, the client) already has it. */
export function quienDijoSer(mensajes: string[], sabidos: string[]): string {
  if (mensajes.some((m) => SIN_NOMBRE.test(limpio(m)))) return "";
  const palabras = (x: string) => plano(x).split(/[^a-z]+/).filter((w) => w.length > 2 && !/^(?:del|los|las|the)$/.test(w)), hay = new Set(sabidos.flatMap(palabras));
  const nombre = mensajes.flatMap((m) => [...m.matchAll(PERSONA)].map((x) => x[1]!)).at(-1) ?? "";
  return nombre && !palabras(nombre).some((w) => hay.has(w)) && !/(?:ing|ador|adora|ista)$/i.test(nombre.split(" ")[0]!) ? sinPunto(nombre) : "";
}

const FONO = /(?<!\d)(?:\+?506[ -]?)?([2-8]\d{3})[ -]?(\d{4})(?!\d)/g;
const MIO = /\b(?:mi|mio|mia|mis|yo|soy|somos|nosotros|nuestr[oa]|de parte de|cotiza|(?:me|nos) (?:pued\w* |podr\w* )?(?:llam\w*|escrib\w*|contact\w*|busc\w*)|(?:llam|escrib|contact)\w*(?:me|nos)|my|mine|our|ours|i am|im|we are|were|(?:call|text|reach|contact) (?:me|us))\b/g;
const DEL_CLIENTE = /\b(?:cliente|clienta|clientes|client|clients|customer|su|suyo|de (?:el|ella|ellos)|el de el|his|her|hers|their|theirs|him|them|(?:a|for) nombre de)\b/g;
/** Whose each phone of a message is: the last one named before it, or the first one right after when nobody was named. */
export function telefonosDe(texto: string, cliente: string, propios: string[]): { cliente: string; propio: string; sueltos: string[] } {
  const t = plano(texto).replace(/['’]/g, ""), n = [...t.matchAll(FONO)], r = { cliente: "", propio: "", sueltos: [] as string[] };
  const nombre = (x: string) => { const p = plano(x).replace(/['’]/g, "").split(/[^a-z0-9]+/).filter((w) => w.length > 3 && !/^(?:dona|para|cliente|clienta)$/.test(w)); return p.length ? new RegExp(`\\b(?:${p.join("|")})\\b`, "g") : null; };
  const deEl = [DEL_CLIENTE, nombre(cliente)], mios = [MIO, ...propios.map(nombre)];
  const donde = (s: string, l: (RegExp | null)[], ultimo: boolean) => { const i = l.flatMap((x) => (x ? [...s.matchAll(x)].map((m) => m.index) : [])); return i.length ? (ultimo ? Math.max(...i) : Math.min(...i)) : -1; };
  n.forEach((m, i) => {
    const numero = m[1]! + m[2]!, fin = m.index + m[0].length, antes = t.slice(i ? n[i - 1]!.index + n[i - 1]![0].length : 0, m.index), despues = t.slice(fin, n[i + 1]?.index ?? t.length);
    // «8888 1111 es el mío».
    const pegado = /^\W{0,3}(?:(?:que )?(?:es|is|son) )(?:el )?(?:(mio|mi \w+|mine|my \w+|nuestro|ours)|(suyo|de el|de ella|del client\w*|his|hers|the client\w*))\b/.exec(despues);
    let mio = pegado?.[1] ? 1 : -1, suyo = pegado?.[2] ? 1 : -1;
    if (!pegado) { mio = donde(antes, mios, true); suyo = donde(antes, deEl, true); if (mio < 0 && suyo < 0) { const a = despues.split(/[.;\n]/)[0]!; const x = donde(a, mios, false), y = donde(a, deEl, false); mio = x >= 0 && (y < 0 || x < y) ? 1 : -1; suyo = y >= 0 && mio < 0 ? 1 : -1; } }
    if (mio > suyo) r.propio = numero; else if (suyo > mio) r.cliente = numero; else r.sueltos.push(numero);
  });
  return r;
}
