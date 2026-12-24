import type { ToolContext } from "@/lib/asistente/types";
import { plano } from "./_comun";
import { enSusPalabras } from "./lector";
import { numerosDichos } from "./numeros";

/**
 * What a résumé or a letter says about the person has to be in their words. The text is read sentence by sentence and word by
 * word: a word that is neither theirs nor plain connecting language makes the whole sentence go. In doubt, it is left out.
 */
const palabras = (t: string) => new Set(t.split(/\s+/));
/** Connecting language: it claims nothing by itself. */
const NEUTRAS = palabras(
  "que con por para como del las los una uno unos unas ser son era eran fue soy estoy estuve estar esta este esto estos estas ese esa eso esos esas sus mis mio nos les muy mas tan hay han fui donde cuando cual cuales quien desde hasta entre sobre durante tambien ademas asi ahi alli aqui sido siendo todo toda todos todas otro otra otros otras cada mismo misma "
  + "persona usar uso utilizo utilizar tengo tenia tuve tener cuento contar poseo hago hice hacer hacia haciendo he realice realizar realizaba realizando encargue encargaba encargada encargado encargarme dedique dedicaba dedicarme busco buscando quiero quisiera deseo gustaria gusta interesa puedo podria se saber "
  + "trabajo trabajos trabaje trabajaba trabajar trabajado trabajando labore laborar laborado empleo puesto puestos cargo funciones tareas labores laboral ejerci previa uso incluye incluyen incluian habilidades conocimiento conocimientos area lugar anos ano mes meses tiempo parte forma "
  + "person use using the and with for from that this these those was were been being have has had did does done her his its our their them they you your who which where when while also both each other others into onto about over all any some more most very work works worked working job jobs role position positions looking want would like can could able know do my mine me am are is in on at of to as an "
  + "years year months month skills include includes included including tasks duties responsible knowledge area place time part handled did doing",
);
const DE_CARTA = palabras(
  "programar concretar coordinar indicarme escribo escribirles escribirle dirijo estimado estimada estimados estimadas senores senor senora postular postularme postulo aplicar solicitar solicitud vacante plaza interes interesado interesada oportunidad conversar hablar conversacion conocer conocerles conocerlos contarles contarle comentarles aportar ayudar ayudarles ayuda ayudarme apoyar apoyarles contribuir colaborar sumar sumarme formar equipo empresa negocio entrevista disposicion ordenes quedo espero esperar agradezco agradecer agradeceria gracias muchas mucho gusto gusten guste permite permiten permitiria permitirme sirve sirven servir servira servirme utiles util prepara preparado preparada personalmente detalle propuesta considerar consideren revisar leer carta pronto cuanto ante cualquier consulta atentamente cordialmente saludos creo pienso considero motivo razon "
  + "look discuss discussing schedule arrange writing write apply applying application opening opportunity interest interested talk speak chance discuss meet join joining team company business help helping contribute contributing thank thanks welcome grateful appreciate consider considering consideration forward hearing hear soon interview reading letter dear sincerely regards believe think useful learn learning bring happy glad please feel free contact questions available",
);
/** Words that say the same: having a job is experience, having studied is an education. */
const IGUALES: readonly (readonly [RegExp, RegExp])[] = [
  [/^experien/, /\b(?:experien\w*|trabaj\w*|labor\w*|brete\w*|chamb\w*|work\w*|job\w*|\w{3,}aba|atendi\w*|meses|anos|years|months)\b/],
  [/^(?:estudi|formacion|educaci|studi|educat|gradu)/, /\b(?:estudi\w*|curs\w*|colegio|cole|escuela|bachiller\w*|tecnico|universi\w*|titulo|diploma|gradu\w*|noveno|stud\w*|course\w*|school|college|degree)\b/],
  [/^(?:actual|sigo|current|still)/, /\b(?:actual\w*|sigo|ahora|hoy|desde|todavia|current\w*|still|now|since|present)\b/],
  [/^(?:licenci|licens)/, /\b(?:licen\w*|[abcde][1-5])\b/],
  [/^(?:disponib|availab)/, /\b(?:disponib\w*|puedo|horario\w*|availab\w*|can|noche|fines de semana|weekends?)\b/],
  [/^(?:client|customer)/, /\b(?:client\w*|gente|publico|customer\w*|people|guests?)\b/],
];
const NUMERO = /^(?:dos|tres|cuatro|cinco|seis|siete|ocho|nueve|diez|once|doce|quince|veinte|medio|media|one|two|three|four|five|six|seven|eight|nine|ten|half|eleven|twelve|fifteen|twenty)$/;
const cifras = (t: string) => new Set([...numerosDichos(t).flatMap((n) => n.valores), ...(plano(t).match(/\d+/g) ?? []).map(Number)]);
const oraciones = (t: string) => t.split(/(?<=[.!?…])\s+/).map((x) => x.trim()).filter(Boolean);

/** The words that are neither theirs nor plain connecting language. */
export function sinRespaldo(texto: string, fuente: string, o: { carta?: boolean } = {}): string[] {
  const f = plano(fuente), suyas = cifras(fuente);
  // «Una persona» is not a number.
  const mal = [...cifras(texto)].filter((n) => !suyas.has(n) && (n !== 1 || /\b1\b/.test(texto))).map(String);
  for (const w of plano(texto).replace(/['’]/g, " ").match(/[a-z][a-z0-9+#]{2,}/g) ?? []) {
    if (NEUTRAS.has(w) || NUMERO.test(w) || (o.carta && DE_CARTA.has(w))) continue;
    if (IGUALES.some(([a, b]) => a.test(w) && b.test(f)) || enSusPalabras(w, fuente, 1) && (!/^excelen/.test(w) || /\bexcelen/.test(f))) continue;
    mal.push(w);
  }
  return mal;
}
/** A fact they told is in the text, with every number and most of its words. */
export function estaDicho(hecho: string, texto: string, parte = 0.7): boolean {
  const suyas = cifras(texto); if ([...cifras(hecho)].some((n) => !suyas.has(n) && (n !== 1 || /\b1\b/.test(hecho)))) return false;
  const w = (plano(hecho).match(/[a-z0-9]{4,}/g) ?? []).filter((x) => !NEUTRAS.has(x) && !NUMERO.test(x));
  return !w.length || w.filter((x) => enSusPalabras(x, texto, 1)).length >= w.length * parte;
}
const raicesPropias = (x: string) => (plano(x).match(/[a-z0-9]{4,}/g) ?? []).filter((w) => !NEUTRAS.has(w) && !DE_CARTA.has(w) && !NUMERO.test(w)).length;
/** Paragraphs with every fact in them. A missing one goes in whole, as they told it, in place of the sentence that said it by halves. */
export function conTodo(parrafos: string[], hechos: string, todo: string): string[] {
  const faltan = oraciones(hechos).filter((h) => !/^(?:no tengo|sin|i have no|i don['’]?t have|no) /i.test(h) && !estaDicho(h, todo));
  const quedan = parrafos.map((p) => oraciones(p).filter((x) => !faltan.some((h) => raicesPropias(x) > 0 && estaDicho(x, h))).join(" "));
  return faltan.length ? [[quedan[0], ...faltan].filter(Boolean).join(" "), ...quedan.slice(1)] : parrafos;
}
/** One fact, one sentence: of two that say the same («Atendí clientes durante dos años…», «Atendí clientes dos años…») the first stays. */
export function sinRepetir(parrafos: string[]): string[] {
  const dichas: string[] = [];
  return parrafos.map((p) => oraciones(p).filter((x) => {
    if (raicesPropias(x) > 1 && dichas.some((y) => estaDicho(x, y, 1))) return false;
    dichas.push(x); return true;
  }).join(" "));
}
/** Each sentence that does not hold is written again once, only with their facts; if it still does not hold, it goes. */
export async function sostener(parrafos: string[], vale: (oracion: string) => boolean, hechos: string, ctx: ToolContext): Promise<string[]> {
  const partes = parrafos.map(oraciones), malas = [...new Set(partes.flat().filter((x) => !vale(x)))].slice(0, 6), otra = new Map<string, string>();
  if (malas.length && ctx.ia) {
    const r = await ctx.ia({
      system: `Corrige oraciones de un currículum o una carta que dicen cosas que la persona no contó. Reescriba cada una en primera persona usando SOLO los hechos y las mismas palabras de la persona; no agregue cualidades, experiencia ni resultados. Mantenga enteras las listas y las cifras. Si a una oración no le queda nada cierto que decir, devuelva "". Conserve el tiempo en que habla la persona: si dice que lo hace ahora, va en presente. Mismo idioma de la oración. Conteste SOLO este JSON, con el mismo número y orden de oraciones: {"oraciones":["..."]}`,
      user: `HECHOS:\n${hechos.slice(0, 3000)}\n\nORACIONES:\n${JSON.stringify(malas)}`,
    }, 700, (j) => { const l = (j as { oraciones?: unknown } | null)?.oraciones; return Array.isArray(l) && l.length === malas.length ? l.map((x) => (typeof x === "string" ? x.trim() : "")) : null; }).catch(() => null);
    r?.forEach((x, i) => { if (x && !/[–|]/.test(x) && oraciones(x).every(vale)) otra.set(malas[i], x); });
  }
  const dichas = new Set<string>();
  return partes.map((l) => l.map((x) => (vale(x) ? x : otra.get(x) ?? "")).filter((x) => x && !dichas.has(plano(x)) && !!dichas.add(plano(x))).map((x) => x.replace(/([^.!?…])$/, "$1.")).join(" "));
}
const clausulas = (texto: string) => texto.split(/[.,;:\n!?]+|\s+(?:pero|porque|aunque|y s[ií]|but|because|and)\s+/i).map((x) => x.trim()).filter(Boolean);
/** Said only as what they are looking for: a position they want is not a job they had. */
export function soloDeseado(valor: string, texto: string): boolean {
  const w = (plano(valor).match(/[a-z]{4,}/g) ?? []).filter((x) => !NEUTRAS.has(x)), dicen = clausulas(texto).filter((p) => w.length > 0 && w.every((x) => enSusPalabras(x, p, 1)));
  return dicen.length > 0 && dicen.every((p) => /\b(?:busco|buscando|quiero|quisiera|me gustaria|me interesa|aplicar|aplico|postul\w*|looking for|want|would like|id like|hoping|apply\w*)\b/.test(plano(p).replace(/['’]/g, "")));
}
/** The parts of a message where the person says they do NOT have it, or only that they would like to. */
const NIEGA = /\b(?:no|nunca|jamas|ni|tampoco|sin|never|not|don ?t|didn ?t|haven ?t|without|can ?t)\b/;
const DESEA = /\b(?:quiero aprender|quisiera aprender|me gustaria aprender|voy a aprender|pienso (?:estudiar|sacar)|quiero (?:estudiar|sacar)|want to learn|would like to learn|plan to (?:study|learn))\b/;
/** Said only as something they do not have: «no sé inglés» is not English. */
export function soloNegado(valor: string, texto: string): boolean {
  if (NIEGA.test(plano(valor))) return false;
  const claves = (plano(valor).match(/[a-z0-9]{3,}/g) ?? []).filter((w) => !NEUTRAS.has(w) && !/^(?:manejo|nivel|level|uso)$/.test(w));
  const dicen = clausulas(texto).filter((p) => claves.some((w) => enSusPalabras(w, p, 1)));
  return dicen.length > 0 && dicen.every((p) => { const t = plano(p).replace(/['’]/g, " "); return NIEGA.test(t) || DESEA.test(t); });
}

/** «Ayudo a mi tía» told as «ayudé»: what they still do is not put in the past. */
export function cambiaTiempo(oracion: string, dicho: string): boolean {
  const t = dicho.toLowerCase(), sigue = (raiz: string) => new RegExp(`(?<!\\p{L})${raiz}(?:o|amos|emos|imos)(?!\\p{L})`, "u").test(t) && !new RegExp(`(?<!\\p{L})${raiz}(?:é|e|í|aba|ía|ia|aban)(?!\\p{L})`, "u").test(t);
  for (const m of oracion.toLowerCase().matchAll(/(?<!\p{L})(\p{L}{3,})(?:é|í|aba|ía)(?!\p{L})/gu)) if (sigue(m[1])) return true;
  // «Trabajé de recepcionista», of the job they said they have.
  if (/(?<!\p{L})(?:trabajé|fui|laboré|estuve)(?!\p{L})/iu.test(oracion) && /(?<!\p{L})(?:trabajo (?:en|de|como|para)|ayudo|cuido|atiendo|cobro|vendo|limpio|cocino|reparto|llevo|estoy trabajando|actualmente|ahorita|sigo (?:en|ahí|ahi))(?!\p{L})/iu.test(t) && !/(?<!\p{L})(?:trabaj[eé]|fui|estuve|antes|hasta|ayud[eé]|cuid[eé]|\p{L}{3,}aba)(?!\p{L})/iu.test(t)) return true;
  // Nothing was told in the past: «sueldo portones» is not «realicé la suelda».
  const pasado = /(?<!\p{L})(?!(?:café|aquí|allí|así|ahí|comité|bebé|porqué|también)(?!\p{L}))(?:\p{L}{3,}(?:é|í|aba|aban|ía|ían)|hice|hizo|fui|era|tuve|estuve|antes|hasta|he|pas(?:e|é))(?!\p{L})/iu;
  if (/(?<!\p{L})(?!(?:café|aquí|allí|así|ahí|comité|bebé|porqué)(?!\p{L}))(?:\p{L}{4,}(?:é|í)|hice|fui)(?!\p{L})/iu.test(oracion) && /(?<!\p{L})(?!como|cuando|trabajo de|año)\p{L}{3,}o(?!\p{L})/iu.test(t) && !pasado.test(dicho) && !/\b(?:trabaje|atendi|cuide|estudie|termine|saque|hacia|\w{3,}aba|19\d\d|20\d\d)\b/.test(plano(dicho))) return true;
  const p = plano(dicho).replace(/['’]/g, "");
  for (const m of plano(oracion).matchAll(/\b([a-z]{3,}?)(?:ed)\b/g)) if (new RegExp(`\\bi (?:\\w+ )?${m[1]}(?:e)?\\b`).test(p) && !new RegExp(`\\b${m[1]}ed\\b`).test(p)) return true;
  return false;
}
/** A sentence of the résumé summary holds with the facts alone: the position they want is not one of them. */
export const valeEnResumen = (x: string, hechos: string, dicho = ""): boolean => !sinRespaldo(x, hechos).length && !cambiaTiempo(x, dicho || hechos);

const DEL_PUESTO = /\b(?:puesto|vacante|cargo|plaza|postul\w*|aplicar|solicitar|position|role|opening|apply\w*|job)\b/;
const DE_SI = /(?:^|[^\p{L}])(?:tengo|soy|sé(?= )|he|trabaj[eé]|cuento con|manejo|domino|poseo|conozco|fui|hice|estudi[eé]|aprend[ií]|puedo|estoy|mi (?:experiencia|trabajo|formaci[oó]n|paso|perfil)|mis|i have|i['’]ve|i am|i['’]m|i know|i can|i worked|i was|i did|i speak|i studied|my)(?![\p{L}])/iu;
/**
 * A paragraph of the letter. What is said about the person has to be theirs; the position and the ad only count when the sentence
 * speaks about the position or the company.
 */
export function parrafoDicho(texto: string, o: { suyo: string; puesto: string; anuncio: string }): string {
  return oraciones(texto).filter((x) => {
    const t = plano(x), deSi = DE_SI.test(x);
    if (cambiaTiempo(x, o.suyo)) return false;
    // «Gracias por su atención» is courtesy; «atención al cliente» is a skill.
    const y = /\b(?:gracias|agradez\w*|thank)\b/.test(t) ? x.replace(/\batenci[oó]n\b/gi, "").replace(/\battention\b/gi, "") : x;
    if (soloNegado(x, o.suyo) && deSi) return false;
    return !sinRespaldo(y, [o.suyo, !deSi || DEL_PUESTO.test(t) ? o.puesto : "", deSi ? "" : o.anuncio].join("\n"), { carta: true }).length;
  }).join(" ");
}

/** «They want someone who speaks English»: what the others ask for, not something the person said of themselves. */
const PIDEN = /^(?:(?:y|and|pero|but) )?(?:(?:ellos|ellas|they|(?:el|la|los|las|the|su|sus|their) \w+(?: \w+)?) )?(?:quieren?|piden?|buscan?|necesitan?|ocupan?|exigen?|prefieren?|wants?|needs?|asks? for|requires?|prefers?|(?:are|is) looking for)\b/;
export function esLoQuePiden(x: string): boolean {
  const t = plano(x), m = PIDEN.exec(t);
  return !!m && !/\b(?:yo|me|mi|mis|i|my|tengo|soy|puedo|estoy|hablo|manejo|cumplo)\b/.test(t.slice(m[0].length));
}
/** Said only as what the others ask for, in this message or before. */
export function soloPedido(valor: string, texto: string): boolean {
  const claves = (plano(valor).match(/[a-z0-9]{4,}/g) ?? []).filter((w) => !NEUTRAS.has(w) && !NUMERO.test(w)); if (!claves.length) return false;
  const dicen = clausulas(texto.replace(/^- "/gm, "")).filter((p) => claves.filter((w) => enSusPalabras(w, p, 1)).length >= claves.length * 0.5);
  return dicen.length > 0 && dicen.every(esLoQuePiden);
}
/** A fact without what was said to the assistant about it: «es básico, no intermedio, no quiero mentir» is «es básico». */
export const sinComentarios = (x: string): string => x
  .replace(/(?:^|[,;]\s*|\s+(?:y|and|porque|because)\s+)(?:(?:yo|i)\s+)?(?:no\s+(?:quiero|quisiera|me\s+gusta|voy\s+a|puedo)|(?:do\s+not|don['’]?t)\s+(?:want|like)(?:\s+to)?|(?:will\s+not|won['’]?t))\s+(?:mentir|exagerar|inventar|enga[ñn]ar|quedar\s+mal|lie|exaggerate|make\s+(?:it|things)\s+up)(?!\p{L})[^,;.]*/giu, "")
  .replace(/(?<!\p{L})(es|son|is|are)\s+(\p{L}+),\s+(?:no|not)\s+\p{L}+(?=\s*(?:[,;.]|$))/giu, "$1 $2")
  .replace(/(?<!\p{L})(poco|poquito|algo|a little|a bit)([^,;.]*),\s+(?:no|not)\s+(?:mucho|tanto|much|a lot)(?=\s*(?:[,;.]|$))/giu, "$1$2").trim();
/** The earlier messages without what the person asked to take out, so it does not come back on a later change. */
export const sinLoQuitado = (dichos: string, quitado: string[]): string => (!quitado.length ? dichos : dichos.split("\n").map((l) => {
  const m = /^- "([\s\S]*?)"?$/.exec(l); if (!m) return l;
  const queda = m[1].split(/(?<=[.;,])\s+/).filter((c) => !raicesPropias(c) || !quitado.some((q) => estaDicho(c, q, 0.5)));
  return queda.length ? `- "${queda.join(" ")}"` : "";
}).filter(Boolean).join("\n"));
