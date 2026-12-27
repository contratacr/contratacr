import { numerosDichos } from '@/lib/asistente/flujos/documentos/numeros';

/**
 * WHOSE QUOTE IS IT? (24-Dec-2026). «I need a quote», or works with their prices told with nothing else, can be the quote a person is
 * going to give their client or the prices they want from somebody. It is asked, with two buttons, instead of guessing. Pure.
 */
const fold = (t: string) => t.normalize('NFD').replace(/[\u0300-\u036f’']/g, '').toLowerCase();

/** «Necesito una cotización», «I need an estimate», and nothing else. */
const SOLA = /^\W*(?:(?:hola|buenas|hi|hello|hey)\W+)?(?:(?:yo\s+)?(?:necesito|ocupo|quiero|quisiera)|i (?:need|want)|id like|i would like|need)\s+(?:una?|an?)\s+(?:cotizacion|presupuesto|proforma|quote|estimate)(?:\s+(?:por favor|porfa|please))?\W*$/;
/** Round 61: «ayúdeme con una cotización», «help me price a job»: said the same way, and what comes after are the amounts of it. */
const AYUDA = /^\W*(?:(?:hola|buenas|hi|hello|hey)\W+)?(?:(?:me\s+)?(?:ayud\w*|puede ayudar\w*|colabor\w*)(?:\s+(?:a|con|para))?(?:\s+(?:hacer|preparar|armar|sacar))?\s+(?:una|la|mi)\s+(?:cotizacion|proforma)|(?:can you |could you |please )?help(?: me)?(?:\s+(?:with|make|do|write|prepare|to make))?\s+(?:a|an|my)\s+(?:quote|estimate)|(?:can you |please )?help me price (?:a|this|my) (?:job|work))(?:\s+(?:por favor|porfa|please))?\W*$/;
/** Looking for somebody or something, saying what they can pay, renting, selling or asking about work: not a quote of theirs. */
const OTRA_COSA = /\?|\b(?:busco|buscando|ocupo|necesito|quiero|quien|donde|cuanto|precio de|tengo \S+ (?:para|de)|presupuesto de|maximo|menos de|hasta|need|looking|find|who|where|how much|budget|under|i have|alquil\w*|rent\w*|vendo|compro|sell\w*|salario|sueldo|salary|empleo|trabajo de|vacante|job|curriculum|resume|carta|letter|pague|pagaron|me cobr\w*|charged me|estafa|scam|mensaje|message|text|me debe\w*|owes?)\b/;
const DE_CLIENTE = /\b(?:client[ea]|customer|client|familia|family|don|dona|senora?|sra?|mrs?|para (?:el|la) (?:soda|casa de)|cobro|le sale|les sale)\b/;

/** «45 dollars», «$45»: an amount too, whatever it is. */
export const enDolares = (text: string, n: { index: number; end: number }): boolean => /^\s*(?:d[oó]lares|dollars?|usd|bucks)\b/i.test(text.slice(n.end)) || /\$\s*$/.test(text.slice(0, n.index));

export function cotizacionSinDueno(text: string): 'sola' | 'dictada' | null {
  const t = fold(text);
  if (SOLA.test(t) || AYUDA.test(t)) return 'sola';
  if (OTRA_COSA.test(t)) return null;
  const montos = numerosDichos(text).filter((n) => n.monto && n.valores[0]! >= 1000 || enDolares(text, n)).length;
  return montos > 1 || montos === 1 && DE_CLIENTE.test(t) ? 'dictada' : null;
}

/** «Me cobraron 45 mil por revisar la lavadora»: what somebody asked of them, never a quote of theirs. */
export const leCobraron = (text: string): boolean => /\b(?:me|nos)(?: \w+){0,2} (?:cobr|clav)\w+\b|\b(?:charged|charging|charge|quoted|billed) (?:me|us)\b/.test(fold(text));

/** The answer to that question: theirs («es para un cliente mío», a dictation with names or prices) or what they want quoted. */
export function respondeQueEsSuya(text: string): boolean {
  const t = fold(text);
  if (leCobraron(text)) return false;
  if (/\b(?:me coticen|que me|quote me|(?:para|for) (?:mi|mis|me|my)\b|busco|i need (?:a|an|someone))/.test(t)) return false;
  return /\b(?:client[ea]s?|clients?|customers?)\b/.test(t) || numerosDichos(text).some((n) => n.monto || enDolares(text, n)) || /\b(?:para|for) (?:don|dona|el senor|la senora|mr|mrs|ms|la familia|the)\b/.test(t) || /(?:^|\s)(?:para|for) \p{Lu}\p{Ll}+/u.test(text);
}

/** After a dictation, without answering: they go on with the quote («los materiales van aparte», «agréguele el IVA»). */
export function sigueCotizando(text: string): boolean {
  const t = fold(text);
  return !/\?|\b(?:me coticen|que me|quote me|busco|ocupo|necesito (?:un|una)|i need (?:a|an|someone)|publi\w*)\b/.test(t) && /\b(?:materiales?|mano de obra|iva|impuesto|nota|garantia|adelanto|descuento|vigencia|vale (?:por)?|se llama|materials?|labou?r|vat|tax|note|warranty|deposit|discount|valid)\b/.test(t);
}

/** A quote was asked for or dictated in this chat, and they did not say that they want others to quote them: the amounts told since then are lines of it. */
export const cotizaAqui = (previos: readonly string[]): boolean => {
  const i = previos.findLastIndex((x) => x.length < 260 && cotizacionSinDueno(x));
  return i >= 0 && !previos.slice(i + 1).some((x) => /\b(?:me coticen|que me|quote me|busco|ocupo|necesito|looking for|i need)\b/.test(fold(x)));
};
