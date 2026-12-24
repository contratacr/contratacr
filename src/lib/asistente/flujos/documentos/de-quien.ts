import { plano, sinPunto } from "./_comun";

/**
 * WHAT IS GIVEN AWAY AND WHOSE PHONE IT IS (24-Dec-2026). Two things a quote asked again or put in the wrong place: a work the person said
 * goes free has a price, zero; and a phone belongs to whoever was being talked about right before it, number by number. Pure.
 */
const NO_IMPUESTO = String.raw`(?! (?:el |la |los |the |any )?(?:iva|impuesto|tax|vat|por adelantado|adelanto|antes|hasta|upfront|until|extra por))`;
const REGALO = new RegExp(String.raw`\b(?:regalad[oa]s?|de regalo|regalo|(?:se |le |les |te )?(?:lo |la |los |las )?regal(?:o|amos|e|aria)|(?:de |como |por )?cortesia|gratis|gratuit[oa]s?|sin (?:ningun )?(?:costo|cobro|cargo|cobrar\w*)|(?:no|tampoco) (?:se |le |les |te |lo |la |los |las )*(?:voy a |vamos a )?cobr\w*${NO_IMPUESTO}|(?:va|van|corre|corren|eso|esa|ese|queda|quedan) por mi cuenta|(?:por|de) (?:cuenta de )?la casa|de (?:feria|ñapa|napa)|(?:for|is|are|its|goes|go) free|free (?:of charge|with)|(?:at )?no (?:extra |additional )?(?:charge|cost)|free|complimentary|on (?:the house|me)|(?:ill |i will |we will |well )?throw(?:ing)? (?:in|it in|that in|them in)|(?:thrown|tossed) in|as a gift|(?:wont|will not|not going to|dont|do not|not|im not|never) (?:charge|charging)${NO_IMPUESTO})\b`, "g");
/** «Tax free», «free estimate», «visita gratis si acepta» are not a line that goes free. */
const NO_ES = /\b(?:tax|duty|hands|lead|oil|rust|stress|sugar|toll) free\b|\bfree (?:estimate|quote|time|shipping zone)\b|\bya no (?:es|va|sera) (?:gratis|regalad[oa]|cortesia)\b|\b(?:not|isnt|no) (?:es |va )?(?:for )?(?:free|gratis|regalad[oa])\b/g;
const SI_COBRA = /\b(?:ya no (?:es|va|sera) (?:gratis|regalad[oa]|cortesia)|mejor (?:si )?(?:se |le |les )?(?:lo |la )?(?:cobr\w*|cotiz\w*)|si (?:se )?(?:la|lo|las|los)? ?cobro|(?:not|isnt) (?:for )?free|ill charge|no (?:es|va) (?:gratis|regalad[oa]))\b/;
const limpio = (t: string) => plano(t).replace(/['’]/g, "").replace(/\bñ/g, "n");
export const esRegalo = (t: string): boolean => { const x = limpio(t).replace(NO_ES, " "); return x.search(REGALO) >= 0; };
/** The name of the work without «va de cortesía». */
export const sinRegalo = (t: string): string => {
  const corto = t.replace(/\s*[,:(–-]?\s*(?:(?:que\s+)?(?:se\s+)?(?:es|va|van|son|ser[ií]a|ir[ií]a|is|are|goes)\s+)?(?:(?:de\s+|como\s+)?(?:cortes[ií]a|regalo)|regalad[oa]s?|gratis|gratuit[oa]s?|sin\s+(?:costo|cobro|cargo)|free(?:\s+of\s+charge)?|for\s+free|(?:at\s+)?no\s+charge|complimentary|on\s+the\s+house|de\s+feria)(?:\s+(?:adicional|extra))?\)?(?=\s*(?:$|[,.;]))/giu, "").replace(/^\s*(?:(?:le|les|se)\s+(?:lo\s+|la\s+)?)?(?:regalo|regalamos)\s+/iu, "").trim();
  return /\p{L}{3}/u.test(corto) ? sinPunto(corto) : t;
};
const raices = (t: string) => new Set((limpio(t).match(/[a-z]{4,}/g) ?? []).filter((w) => !/^(?:para|como|este|esta|esto|unos|unas|with|from|that|this|them|todo|toda|gratis|regal\w*|cortesia|free|charge|costo|cobr\w*|cuenta|casa|cuanto|unidad|much|unit)$/.test(w)).map((w) => w.slice(0, 5)));
/** The lines without a price that the person said go free. `trozos`: the messages, with the question each short one answers. */
export function regaladas(descripciones: string[], trozos: string[]): boolean[] {
  const claves = descripciones.map(raices), libre = descripciones.map(() => false);
  for (const trozo of trozos) {
    const partes = limpio(trozo).split(/[.;,\n?\]]+|\s(?:y|and|pero|but)\s/).map((x) => x.trim()).filter(Boolean);
    partes.forEach((p, i) => {
      const cobra = SI_COBRA.test(p), da = !cobra && esRegalo(p); if (!cobra && !da) return;
      const mejores = (t: string) => { const w = raices(t), n = claves.map((c) => [...c].filter((x) => w.has(x)).length), max = Math.max(0, ...n); return max ? n.flatMap((x, k) => (x === max ? [k] : [])) : []; };
      let suyas = mejores(p);
      // «El traslado y la limpieza van gratis»; «y la limpieza, esa va de regalo».
      if (!suyas.length) for (let k = i - 1; k >= 0 && !suyas.length; k--) { if (/\d/.test(partes[k]!) && !/^\[?a la pregunta/.test(partes[k]!)) break; suyas = mejores(partes[k]!); }
      else if (/\b(?:van|son|are|amb[oa]s|both|l[oa]s dos)\b/.test(p) && i > 0 && !/\d/.test(partes[i - 1]!)) suyas = [...suyas, ...mejores(partes[i - 1]!)];
      // The only work named, and nothing else it could be.
      if (!suyas.length && descripciones.length === 1) suyas = [0];
      for (const k of suyas) libre[k] = da;
    });
  }
  return libre;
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
