import { CORREO, cargoSinGritar, mayuscula, partes, plano, sinPunto, una } from "./_comun";
import type { CvEntry } from "@/lib/cv/model";
import { lugarDe } from "@/lib/asistente/tools/buscar/entender";
import { empleador, pareceCargo, pareceLugar } from "./nombres";

/** LEER UN TRABAJO O UN ESTUDIO DICHO EN UNA FRASE. Solo ordena lo que la persona escribió: lo que falte queda vacío. Puro. */
export type Trabajo = { puesto: string; lugar: string; fechas: string; funciones: string };

const MESES = ["ene|jan", "feb", "mar", "abr|apr", "may", "jun", "jul", "ago|aug", "sep|set", "oct", "nov", "dic|dec"];
const MES = String.raw`(?:ene(?:ro)?|feb(?:rero|ruary)?|mar(?:zo|ch)?|abr(?:il)?|apr(?:il)?|mayo?|june?|junio|july?|julio|ago(?:sto)?|aug(?:ust)?|se[pt](?:tiembre|iembre|tember)?|oct(?:ubre|ober)?|nov(?:iembre|ember)?|dic(?:iembre)?|dec(?:ember)?|jan(?:uary)?)\.?`;
const PARTE = String.raw`(?:(?:${MES}\s+(?:del?\s+)?|(?:0?[1-9]|1[0-2])/)?(?:19|20)\d{2})`;
const HOY = String.raw`(?:(?:la\s+)?(?:fecha|actualidad)|actual(?:mente)?|(?:el\s+)?presente|(?:el\s+d[ií]a\s+de\s+)?hoy|ahorita|ahora|the\s+present|present|now|today|current)`;
const RANGO = new RegExp(String.raw`(?:(?<!\p{L})(?:como|m[aá]s\s+o\s+menos|about|around)\s+(?=(?:desde|del?|from|since|entre|between)\s))?(?:\b(?:desde|del?|from|since|entre|between)\s+)?\b(${PARTE})\s*(?:-|–|—|\ba\b|\bal\b|\bhasta\b|\by\b|\band\b|\bto\b|\buntil\b|\btill\b|\bthrough\b|\bthru\b)\s*(?:el\s+|(?:hasta|to)\s+)?(${PARTE}|${HOY})(?![\p{L}\d])`, "iu");
const DESDE = new RegExp(String.raw`\b(?:desde|since|from)\s+(?:el\s+)?(${PARTE})(?!\d)`, "i");
const SOLO = new RegExp(String.raw`(?:\b(?:en|in|del?|el|a[ñn]o|hasta|until)\s+)?\b(${PARTE})(?!\d)`, "i");
/** «Entré en 2019 y salí en 2022», «left in March 2022», «hasta 2022»: a year of leaving is never the one of starting. Leaving school is not leaving a job. */
const ENTRO = String.raw`(?:entr[eé]|empec[eé]|comenc[eé]|inici[eé]|arranqu[eé]|desde|started|began|joined|(?:was|got)\s+hired|since)(?!\p{L})`;
const SALIO = String.raw`(?:sal[ií]|me\s+fui|renunci[eé]|dej[eé]|termin[eé]|me\s+(?:despidieron|echaron|sacaron|retir[eé]|jubil[eé])|(?:i\s+)?(?:left|quit|resigned|finished|stopped|retired)|(?:was|got)\s+(?:laid\s+off|let\s+go|fired))(?!\p{L})(?![^.;\d]{0,30}(?:cole(?:gio)?|escuela|liceo|universidad|school|college|university)(?!\p{L}))`;
const HUECO = String.raw`(?:(?![.;]|sal[ií](?!\p{L}))[^\d]){1,40}?`;
const ENTRO_Y_SALIO = new RegExp(String.raw`(?<!\p{L})${ENTRO}${HUECO}(${PARTE})(?!\d)[^\d.;]{0,30}?(?<!\p{L})${SALIO}${HUECO}(${PARTE})(?!\d)`, "iu");
const AL_SALIR = new RegExp(String.raw`(?<!\p{L})(?:${SALIO}(${HUECO})|(?:hasta|until|till)\s+(?:el\s+|a[ñn]o\s+)*)(${PARTE})(?!\d)`, "iu");
const DURACION = /(?:\b(?:desde|por|durante|for|hace|about|around)\s+)*(?:\b(?:como|unos|casi|about|around|almost)\s+)?\b(\d{1,2}|un|una|dos|tres|cuatro|cinco|seis|siete|ocho|nueve|diez|one|two|three|four|five|six|seven|eight|nine|ten)\s+(?:y\s+medio\s+)?(a[ñn]os?|meses|mes|years?|months?)\b(?!\s+(?:de\s+edad|old))(?:\s+y\s+(?:medio|\d{1,2}\s+meses)|\s+and\s+(?:a\s+half|\d{1,2}\s+months))?/i;

const fechaCorta = (t: string) => {
  const anio = /(?:19|20)\d{2}/.exec(t)![0], num = /^(\d{1,2})\//.exec(t.trim())?.[1], mes = num ? Number(num) : MESES.findIndex((m) => new RegExp(`^(?:${m})`).test(plano(t))) + 1;
  return mes ? `${String(mes).padStart(2, "0")}/${anio}` : anio;
};
const orden = (f: string) => { const [a, b] = f.split("/"); return b ? Number(b) * 12 + Number(a) : Number(a) * 12; };
/** El período en la forma del currículum («03/2019 – 2022», «2020 – Present», «3 años») y el texto sin él. */
/** «Desde el 95», «del 88 al 2003»: the year as it is said. «Desde los 18» is an age, and «del 3 al 15» can be days: neither is touched. */
const conSiglo = (t: string) => t.replace(/(?<!\p{L})((?:desde|del?|entre|since|from)\s+(?:el\s+(?:a[ñn]o\s+)?)?)['’]?([4-9]\d)(?:(\s+(?:al?|y|hasta|to|till|until|and)\s+(?:el\s+)?)['’]?(\d{4}|\d{2})(?![\d.,:]*\d|\s*(?:mil|%|a[ñn]os|years|kilos))|(?=\s*(?:$|[,.;)]|\s(?:hasta|al?\s+la|to|en|con|como|trabaj|y|and|at|as)(?!\p{L}))))/giu, (_x, a: string, b: string, c?: string, e?: string) => `${a}19${b}${c && e ? `${c}${e.length === 4 ? e : `${Number(e) >= 40 ? "19" : "20"}${e}`}` : ""}`);
export function periodoEn(textoDicho: string): { fechas: string; resto: string } {
  const texto0 = conSiglo(textoDicho.replace(/(?<!\p{L})(?:desde|a)\s+los\s+\d{1,2}(?:\s+a[ñn]os)?(?!\p{L})/giu, " "));
  // «A mediados de 2020», «the end of 2019»: the year is what the résumé says.
  const texto = texto0.replace(/(?<!\p{L})(?:(?:mediados|finales|fines|principios|inicios)\s+(?:del?\s+)(?:a[ñn]o\s+)?|(?:the\s+)?(?:end|middle|beginning|start)\s+of\s+|(?:mid|early|late)[ -]\s*)(?=(?:19|20)\d{2})/giu, "");
  const es = ENTRO_Y_SALIO.exec(texto);
  if (es && orden(fechaCorta(es[2]).includes("/") ? fechaCorta(es[2]) : `12/${fechaCorta(es[2])}`) >= orden(fechaCorta(es[1]))) return { fechas: `${fechaCorta(es[1])} – ${fechaCorta(es[2])}`, resto: texto.replace(es[0], " ") };
  const r = RANGO.exec(texto);
  if (r) {
    const inicio = fechaCorta(r[1]), fin = /(?:19|20)\d{2}/.test(r[2]) ? fechaCorta(r[2]) : "Present";
    return { fechas: fin !== "Present" && orden(fin.includes("/") ? fin : `12/${fin}`) < orden(inicio) ? "" : `${inicio} – ${fin}`, resto: texto.replace(r[0], " ") };
  }
  const d = DESDE.exec(texto);
  if (d) return { fechas: `${fechaCorta(d[1])} – Present`, resto: texto.replace(d[0], " ") };
  const fin = AL_SALIR.exec(texto);
  if (fin) return { fechas: `${/^(?:until|till|i\s|left|quit|resigned|finished|stopped|retired|was|got)/i.test(fin[0]) ? "until" : "hasta"} ${fechaCorta(fin[2])}`, resto: texto.replace((fin[1] ?? "").trim().split(/\s+/).length > 3 ? fin[2] : fin[0], " ") };
  const s = SOLO.exec(texto);
  if (s) return { fechas: fechaCorta(s[1]), resto: texto.replace(s[0], " ") };
  const n = DURACION.exec(texto);
  return n ? { fechas: n[0].replace(/^(?:(?:desde|por|durante|for|hace|como|unos|casi|about|around|almost)\s+)+/i, "").toLowerCase(), resto: texto.replace(n[0], " ") } : { fechas: "", resto: texto };
}
/** Of a study, the year it ended is the year of the study. */
export const sinHasta = (f: string) => f.replace(/^(?:hasta|until) /, "");
export const periodoVisible = (f: string, en: boolean) => f.replace(/Present$/, en ? "Present" : "Actualidad");

const ENTRADA = /^\s*(?:(?:primero|luego|despu[eé]s|antes|tambi[eé]n|actualmente|ahora|hoy|y|then|before that|also|currently|now|and)\s*,?\s+)*(?:(?:yo\s+)?(?:trabaj[eéo]|he trabajado|estuve(?:\s+trabajando)?|labor[eé]|fui|era|soy|estoy(?:\s+trabajando)?|I\s+(?:worked|was|am|work|have worked)|I'm|worked)\s+)?(?:(?:como|de|as|a|an|una?|la|el|the)\s+)*/i;
const PROPIA = /\b(?:por\s+cuenta\s+propia|por\s+mi\s+cuenta|independiente|freelance|self[- ]employed|on my own)\b/i;
const FUNCION = /(?:[,.;:]\s*(?:y\s+|and\s+)?|\s+(?:y|and|donde|where)\s+)(?=(?:me\s+encarg|\p{L}+(?:aba|[ií]a|ía|é|í)\b|\p{L}+(?:ing|ed)\b|I\s|(?:hac|atend|manej|cobr|vend|limpi|serv|repar|instal|cuid|prepar|organiz|cocin)))/iu;
const sinArticulo = (t: string) => sinPunto(t).replace(/^(?:una?|el|los|las?|an?|the)\s+/, "");

/** «Limpiaba oficinas», «making cocktails»: what was done, not the position. */
const ES_FUNCION = /^(?:\p{L}+(?:aba|[ií]a)|\p{L}+(?:ando|iendo)|\p{L}{3,}ing)(?!\p{L})/iu;
export const esFuncion = (t: string) => ES_FUNCION.test(t.trim());
/** «Hago instalaciones, tableros y paneles», «I clean pools»: what they do, whatever comes after a comma. */
const YO_HAGO = /^(?:(?:hago|hacemos|arregl[oa](?:mos)?|repar[oa](?:mos)?|instal[oa](?:mos)?|vend(?:o|emos)|limpi[oa](?:mos)?|cocin[oa]mos|cocino|cort[oa]mos|corto|pinto|pintamos|cuid[oa](?:mos)?|atiend[oa]|atendemos|manejo|reparto|doy|damos|construyo|construimos|coso|prepar[oa](?:mos)?|cobro|lavo|lavamos|plancho|ofrezco|ofrecemos|realiz[oa](?:mos)?|fabric[oa](?:mos)?|confecciono|enseño|brind[oa](?:mos)?|me\s+(?:dedico|encargo))|(?:i|we)\s+(?!am\b|was\b|were\b|ha(?:ve|d)\s+an?\b|stud)\p{L}+)\s(?!del?\s)/iu;
/** After a comma, «tableros y paneles» or «atención al cliente» is what was done; a place is written as one. */
const SIN_LUGAR = /^(?!(?:una?|el|la|an?|the)\s)\p{Ll}[^,]*(?:,|\s(?:y|e|and|al?|de|to)\s|(?:s|ci[oó]n|miento|aje|[aei]r|ing)$)/u;
const esListaDeTareas = (t: string) => SIN_LUGAR.test(sinPunto(t)) && !empleador(t);
/** «No me acuerdo de las fechas»: said about the job, and never part of it. */
const NO_RECUERDA = /\s*,?\s*(?:(?:y|pero|but|and)\s+)?(?:no\s+(?:me\s+acuerdo|recuerdo|s[eé])|(?:i\s+)?(?:don['’]?t|can['’]?t|do\s+not)\s+(?:remember|recall|know))\s+(?:bien\s+)?(?:de\s+)?(?:(?:las?|los|the)\s+)?(?:exact\s+)?(?:fechas?|a[ñn]os|dates?|years?)[^,.;]*/iu;
/** «Cajera en Walmart de 2019 a 2022, atendía clientes» → sus cuatro datos. */
export function trabajoDicho(texto: string): Trabajo {
  const p = periodoEn(una(texto, 1200).replace(NO_RECUERDA, "")), { fechas } = p;
  // «Estuve como 4 años, del 2019 al 2023»: the years say it. «En un restaurante que se llama La Brasa»: its name is the place.
  const resto = (/\d{4}/.test(fechas) ? p.resto.replace(new RegExp(String.raw`(?:^\s*(?:(?:estuve|trabaj[eé])\s+)?|\s+(?:estuve|trabaj[eé])\s+)${DURACION.source}`, "i"), " ") : p.resto)
    .replace(/(^|\s)(en|at|in)\s+(?:una?|an?)\s+[\p{L}\s]{3,40}?\s+(?:que\s+se\s+llama(?:ba)?|llamad[oa]|called|named)\s+(?=\p{Lu})/iu, "$1$2 ");
  const c0 = FUNCION.exec(resto), corte = c0 && /^\p{Lu}\p{L}+[ií]a\s+\p{Lu}/u.test(resto.slice(c0.index + c0[0].length)) ? null : c0, cabeza = sinPunto((corte ? resto.slice(0, corte.index) : resto).replace(/\(\s*\)/g, " ").replace(/\s+/g, " ").replace(/\s+([,.;])/g, "$1"));
  let funciones = corte ? sinPunto(resto.slice(corte.index).replace(/^\s*(?:y|and|donde|where)\s+/i, "")) : "";
  const propia = PROPIA.exec(cabeza), base = sinPunto(cabeza.replace(PROPIA, " ").replace(ENTRADA, ""));
  // «en un hotel como recepcionista» o «recepcionista en un hotel»
  const deOficio = /^(?:en|at|for|para|in)\s+([^,]+?)\s*,?\s+de\s+(.+)$/i.exec(base);
  const hace = YO_HAGO.test(base) ? /^(.+?)\s+(en|at|for|para|in)\s+([^,;]+)(?:[,;]\s*(.+))?$/i.exec(base) : null;
  if (YO_HAGO.test(base)) {
    // «I taught at Blue Lotus Studio in Austin», «cocino en una escuela, la Escuela Los Guido»: the place ends at the comma.
    const ahi = hace && (/^at$/i.test(hace[2]) && /\p{Lu}/u.test(hace[3]) || empleador(hace[3])) ? sinPunto(hace[3]) : propia ? (/self|own|freelance/i.test(propia[0]) ? "Self-employed" : "Por cuenta propia") : "";
    return { puesto: "", lugar: mayuscula(sinArticulo(ahi)).slice(0, 160), fechas, funciones: mayuscula([...(ahi && hace && !propia ? [sinPunto(hace[1]), hace[4] ?? ""] : [base]), funciones].filter(Boolean).join(". ")).slice(0, 900) };
  }
  const alReves = /^(?:en|at|for|para|in)\s+(.+?)\s+(?:como|as)\s+(?:an?\s+|the\s+)?(.+)$/i.exec(base) ?? (deOficio && pareceCargo(deOficio[2]) ? deOficio : null);
  // «En Clínica San Gabriel en limpieza», «en un restaurante en Escazú».
  // «En Motorepuestos El Pistón, ajustes de motor, frenos»: the place, and what was done.
  const enComa = alReves ? null : /^(?:en|at|in)\s+([^,]{3,80}),\s*(.+)$/i.exec(base);
  const enEn = alReves || enComa ? null : /^(?:en|at|in)\s+(.+?)\s+(en|at|in)\s+(.+)$/i.exec(base);
  const directo = alReves || enComa || enEn || /^(?:for|para)\s/i.test(base) ? null : /^(.+?)\s+(?:en|at|for|para|with|in)\s+(.+)$/i.exec(base) ?? /^([^,|–—]{3,60}?)\s*[,|–—]\s*(.+)$/.exec(base);
  // «Instalaciones, tableros y paneles», «cajera, limpieza y atención»: no place was said.
  if (directo && !empleador(directo[1]) && !pareceCargo(directo[2]) && /^[,|–—]/.test(base.slice(directo[1].length).trim()) && (esListaDeTareas(directo[2]) || !pareceCargo(directo[1]) && /^(?!(?:una?|el|la|an?|the)\s)\p{Ll}/u.test(directo[2]) && !empleador(directo[2]))) {
    const oficio = pareceCargo(directo[1]);
    return { puesto: oficio ? mayuscula(sinPunto(directo[1])).slice(0, 160) : "", lugar: propia ? (/self|own|freelance/i.test(propia[0]) ? "Self-employed" : "Por cuenta propia") : "", fechas, funciones: mayuscula([oficio ? sinPunto(directo[2]) : base, funciones].filter(Boolean).join(". ")).slice(0, 900) };
  }
  let haciaAhi = "", puesto = alReves ? alReves[2] : directo ? directo[1] : base, lugar = alReves ? alReves[1] : directo ? directo[2] : "";
  // «En Bar Lila sirviendo cócteles»: the place and what was done; the position was not said and is asked.
  const soloLugar = !alReves && !directo && !enComa && !enEn ? /^(?:en|at|in|para|for|EN|AT|IN|PARA|FOR)\s+(.+?)(?:\s+(\p{L}+(?:ando|iendo)|\p{Ll}{3,}ing)(\s.+)?)?$/u.exec(base) : null;
  // «En un catering»: that ending is not always something they did.
  if (soloLugar && /^(?:una?|an?|the|el|la)$/i.test(soloLugar[1])) { lugar = `${soloLugar[2] ?? ""}${soloLugar[3] ?? ""}`; puesto = ""; }
  else if (enComa) { const [uno, ...mas] = enComa[2].split(/\s*,\s*/).filter(Boolean), oficio = pareceCargo(uno) ? uno : ""; lugar = enComa[1]; puesto = oficio; funciones = [oficio ? mas.join(", ") : enComa[2], funciones].filter(Boolean).join(". "); }
  else if (enEn) { const oficio = pareceLugar(enEn[1]) && /^\p{Ll}/u.test(enEn[3]); lugar = oficio ? enEn[1] : `${enEn[1]} ${enEn[2]} ${enEn[3]}`; puesto = oficio ? enEn[3] : ""; }
  else if (soloLugar) { lugar = soloLugar[1]; puesto = ""; funciones = [`${soloLugar[2] ?? ""}${soloLugar[3] ?? ""}`.trim(), funciones].filter(Boolean).join(/\b(?:at|in|for)\b/i.test(base.slice(0, 4)) ? " and " : " y "); }
  else if (lugar && ES_FUNCION.test(puesto)) { if (/(?:ando|iendo)(?!\p{L})/iu.test(puesto)) haciaAhi = puesto; funciones = [puesto, funciones].filter(Boolean).join(". "); puesto = ""; }
  // «Con mi tío en Pérez Zeledón pegando block»: with whom is not the position, and the end is what was done.
  if (/^(?:con|with)\s/i.test(puesto)) puesto = "";
  const haciendo = !funciones || enComa ? /^(.{3,}?)\s+(\p{L}{2,}(?:ando|iendo)(?:\s.+)?)$/iu.exec(lugar) : null;
  if (haciendo && !/^fern?ando$/i.test(haciendo[2])) { lugar = haciendo[1]; funciones = [haciendo[2], funciones].filter(Boolean).join(". "); }
  const cola = /^([^,;]+)[,;]\s*(.{12,})$/.exec(lugar);
  if (cola && !funciones) { lugar = cola[1]; funciones = sinPunto(cola[2]); }
  if (propia) lugar = lugar.replace(/^\s*(?:trabaj[eéo]|worked|work)?\s*(?:hace|como|desde|por|for)?\s*$/i, "");
  if (propia && !lugar) lugar = /self|own|freelance/i.test(propia[0]) ? "Self-employed" : "Por cuenta propia";
  // «Self employed 2010 to 2022 fixing houses»: what they did, not the name of a position.
  if (propia && /^\p{L}{2,}(?:ing|ando|iendo)\s+\p{L}/iu.test(puesto)) { funciones = [puesto, funciones].filter(Boolean).join(". "); puesto = ""; }
  // «Cuidando una señora en Moravia»: a town after what they did is where, not who for.
  if (!puesto && !propia && haciaAhi && /^\p{Lu}/u.test(sinPunto(lugar)) && !empleador(lugar) && lugarDe(sinPunto(lugar))) { funciones = funciones.replace(haciaAhi, `${haciaAhi} en ${sinPunto(lugar)}`); lugar = ""; }
  // «En Seguridad Alfa trabajé 4 años».
  lugar = lugar.replace(/\s+(?:trabaj[eé]|labor[eé]|estuve|i\s+worked)$/i, "");
  // «Almacén El Rey 2019 a 2022», «Hotel Sol, 2020 to 2023, mixing drinks», «Casa Luna, head chef»: the place was said first.
  if (puesto && !propia && pareceLugar(puesto) && (!lugar && fechas || lugar && (pareceCargo(lugar) || /^\p{Ll}/u.test(sinPunto(lugar))))) {
    if (lugar && !pareceCargo(lugar)) funciones = [sinPunto(lugar), funciones].filter(Boolean).join(". ");
    [puesto, lugar] = [lugar && pareceCargo(lugar) ? lugar : "", puesto];
    // «Escuela de Paraíso, de 2015 a 2021, limpiando aulas».
    const ahi = funciones ? null : /^(.{3,}?)[\s,]+(\p{L}{2,}(?:ando|iendo)(?:\s.+)?)$/iu.exec(lugar); if (ahi && !/^(?:fern?ando|orlando|rolando|armando|hernando)$/i.test(ahi[2].split(" ")[0])) { lugar = ahi[1]; funciones = ahi[2]; }
  }
  puesto = mayuscula(sinPunto(puesto));
  return { puesto: puesto.slice(0, 160), lugar: mayuscula(sinArticulo(lugar)).slice(0, 160), fechas, funciones: mayuscula(funciones).slice(0, 900) };
}
const OTRO_TIEMPO = /(?:,|\s+(?:y|and))\s+(?:(?:antes|before\s+that)\s+)?(?:otros?\s+|another\s+)?(\d{1,2}|uno?|dos|tres|cuatro|cinco|seis|one|two|three|four|five|six)\s+(?:(a[ñn]os?|meses|years?|months?)\s+)?(?=(?:en|at|in|de|como|as)\s)/giu;
/** Varios trabajos en un mensaje: uno por renglón, por punto y coma o con «luego…». */
export function trabajosDichos(dicho0: string): Trabajo[] {
  // «Sí, también en un hotel en 2022»: the yes is not the position. «Just the last one: Hospital…» neither.
  const dicho = dicho0.replace(/^\s*(?:(?:just|only|solo|s[oó]lo|nada\s+m[aá]s)\s+)?(?:the\s+|el\s+|la\s+)?(?:last|latest|[uú]ltim[oa])(?:\s+(?:one|job|trabajo))?\s*:\s*/iu, "").replace(/^\s*(?:(?:s[ií]|claro|yes|yeah|yep)(?:\s*[,.]\s*|\s+(?=tambi[eé]n|also|and|y\s))|(?:tambi[eé]n|also)\s+(?=(?:en|at|in|de|como|as)\s))+/iu, "").replace(/^\s*(?:tambi[eé]n|also)\s+(?=(?:en|at|in|de|como|as)\s)/iu, "");
  // «3 años en un call center y 2 en una soda»: another job, with the unit said before.
  const texto = dicho.replace(OTRO_TIEMPO, (todo, n: string, u: string | undefined, i: number) => { const antes = [...dicho.slice(0, i).matchAll(/(a[ñn]os?|meses|years?|months?)(?!\p{L})/giu)].at(-1)?.[0]; return u || antes ? `; ${n} ${u ?? antes} ` : todo; });
  const trozos = texto.split(/\n+|;\s*|[.,]\s+(?=(?:luego|despu[eé]s|antes|tambi[eé]n trabaj|then|before that|after that)\b)|\s+(?:y|and)\s+(?=(?:antes\s+(?:de\s+eso\s+)?|before\s+that\s+)(?:fui\s+|i\s+was\s+)?(?:una?|an?|como|as)\s)|\s+(?:y|and)\s+(?=(?:ahora|actualmente|now|currently|desde\s+(?:el\s+)?\d{4}|since\s+\d{4})\b)|(?<=(?:19|20)\d{2})\s+(?:y|and)\s+(?:(?:luego|despu[eé]s|tambi[eé]n|then|also)\s+)?(?=(?:en|at|in)\s+(?!(?:19|20)\d{2}|total)[^,;.\n]{2,60}?(?:19|20)\d{2})|\s+(?:y|and)\s+(?=(?:de|como|as an?)\s+\p{L}+(?:\s+\p{L}+)?\s+(?:en|at)\s)/iu).map((x) => x.trim()).filter((x) => /\p{L}{3}|\p{Lu}\d\p{Lu}/u.test(x));
  const todos = trozos.map(trabajoDicho);
  // Un trozo sin lugar ni fechas es la continuación del anterior («atendía clientes»).
  return todos.reduce<Trabajo[]>((out, t, i) => {
    if (i && !t.lugar && !t.fechas) out[out.length - 1].funciones = [out[out.length - 1].funciones, mayuscula(sinPunto(trozos[i]))].filter(Boolean).join(". ").slice(0, 900);
    else out.push(t);
    return out;
  }, []).filter((t) => t.puesto || t.lugar || t.fechas && t.funciones).map((t) => ({ ...t, puesto: cargoSinGritar(t.puesto) }));
}
export function estudioDicho(texto: string): CvEntry {
  const { fechas, resto } = periodoEn(una(texto, 300));
  const base = sinPunto(resto.replace(/\(\s*\)/g, " ").replace(/\s+/g, " ").replace(/\s+([,.;])/g, "$1").replace(/^\s*(?:(?:yo\s+)?(?:estudi[eéo]|saqu[eé]|tengo|hice|termin[eé]|complet[eé]|soy|me gradu[eé] de|I (?:studied|have|finished|completed)|studied)\s+)?(?:(?:el|la|un|una|a|an|my|mi)\s+)?/i, ""));
  const m = /^(.+?)\s+(?:en\s+(?:el|la|los|las)|en(?=\s+(?:\p{Lu}{2,}|(?:Universidad|Colegio|Instituto|INA|UCR|Liceo|Escuela)))|del?(?=\s+(?:INA|UCR|TEC|UNED|UNA)\b)|at|from)\s+(.+)$/u.exec(base) ?? /^([^,|–—]{3,90}?)\s*[,|–—]\s*(.+)$/.exec(base);
  return { title: mayuscula(sinPunto(m ? m[1] : base)).slice(0, 160), organization: m ? mayuscula(sinPunto(m[2])).slice(0, 160) : "", period: fechas, description: "" };
}
const NO_ES_VERBO = /^(?:hogar|lugar|taller|mujer|alquiler|celular|militar|popular|escolar|particular|similar|familiar|auxiliar|primer|tercer|super|bachiller|exterior|saber|poder|querer|hacer|deber|soler|computer|customer|server|trailer|manager|worker|winter|summer|water|power|paper)$/;
/** «Cocinar limpiar y planchar», with no comma: each thing they do is one. */
const verbosSueltos = (t: string) => t.replace(/(?<!\p{L})(\p{L}{3,}[aei]r)(?=\s+(\p{L}{3,}[aei]r)(?!\p{L}))/giu, (x, a: string, b: string) => (NO_ES_VERBO.test(plano(a)) || NO_ES_VERBO.test(plano(b)) ? x : `${x},`));
/** Lo que hacía, en renglones. */
export const enRenglones = (t: string) => (t.length > 90 || /[;\n.]\s*\S/.test(t) ? t.split(/[;\n]|\.\s+/) : [t]).map((x) => mayuscula(sinPunto(x))).filter(Boolean).slice(0, 6).map((x) => `- ${x}`).join("\n");
export const listaDicha = (t: string, max = 10) => {
  const limpio = t.replace(CORREO, " ").replace(/^\s*(?:s[eé]\s+(?:usar\s+|hacer\s+|hablar\s+)?|manejo\s+(?!del?\s)|hablo\s+|mis habilidades son\s*:?|tengo\s+|I (?:speak|know|can)\s+|my skills are\s*:?)/i, "");
  return [...new Map(partes(verbosSueltos(limpio)).map((x) => [plano(x), x.slice(0, 80)])).values()].slice(0, max);
};
